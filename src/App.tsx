import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { PortfolioWholePicture } from './intelligence/compoundAnalysis';
import { TopBar, ActiveTab } from './components/TopBar';
import { BriefingsView } from './components/BriefingsView';
import { AdminAuthModal } from './components/AdminAuthModal';
import {
  DEFAULT_USER_PROFILE,
  SEED_CENTRAL_POOL,
  SEED_USER_PROFILES,
} from './intelligence/seedData';
import {
  deriveMarketRegimeSnapshot,
  evaluateDistributionPolicy,
} from './intelligence/engine';
import {
  CentralPoolEvent,
  DistributionResult,
  MarketContextSnapshot,
  SchedulerState,
  SourceProviderStatus,
  UserProfile,
} from './intelligence/types';
import { getProfileSectors } from './intelligence/sectorMapping';

// Code-split secondary views so the initial JS bundle stays lean (< 500 kB)
const OnboardingView = lazy(() =>
  import('./components/OnboardingView').then((m) => ({ default: m.OnboardingView }))
);
const CentralPoolView = lazy(() =>
  import('./components/CentralPoolView').then((m) => ({ default: m.CentralPoolView }))
);
const PrioritiesView = lazy(() =>
  import('./components/PrioritiesView').then((m) => ({ default: m.PrioritiesView }))
);
const ArchitectureView = lazy(() =>
  import('./components/ArchitectureView').then((m) => ({ default: m.ArchitectureView }))
);
const QualityReviewsView = lazy(() =>
  import('./components/QualityReviewsView').then((m) => ({ default: m.QualityReviewsView }))
);

const PROFILE_STORAGE_KEY = 'guardian-angel-active-user-v2';

function getInitialUserIdAndAutostart(): { userId: string; skipOnboarding: boolean } {
  const params = new URLSearchParams(window.location.search);
  const queryUser = params.get('user')?.trim();
  const autostart = params.get('autostart') === '1';

  try {
    const saved = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (queryUser) {
      return { userId: queryUser, skipOnboarding: true };
    }
    if (saved) {
      return { userId: saved, skipOnboarding: true };
    }
  } catch {
    // Ignore storage access errors
  }

  return {
    userId: queryUser || SEED_USER_PROFILES[0].id,
    skipOnboarding: autostart,
  };
}

function buildAuthHeaders(
  token: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function ViewLoadingFallback() {
  return (
    <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-12 text-xs text-[#78716C]">
      Loading view…
    </div>
  );
}

export default function App() {
  const initialBoot = useMemo(() => getInitialUserIdAndAutostart(), []);
  const [profiles, setProfiles] = useState<UserProfile[]>(SEED_USER_PROFILES);
  const [activeUserId, setActiveUserId] = useState<string>(initialBoot.userId);
  const [initialized, setInitialized] = useState<boolean>(initialBoot.skipOnboarding);
  const [poolEvents, setPoolEvents] = useState<CentralPoolEvent[]>(SEED_CENTRAL_POOL);
  const [serverDistribution, setServerDistribution] = useState<DistributionResult | null>(null);
  const [serverWholePicture, setServerWholePicture] = useState<PortfolioWholePicture | null>(null);
  const [marketContext, setMarketContext] = useState<MarketContextSnapshot | null>(null);
  const [sources, setSources] = useState<SourceProviderStatus[]>([]);
  const [scheduler, setScheduler] = useState<SchedulerState | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('briefings');
  const [selectedBriefingId, setSelectedBriefingId] = useState<string | null>(null);
  const [selectedPoolEventId, setSelectedPoolEventId] = useState<string | null>(
    SEED_CENTRAL_POOL[0]?.id ?? null
  );
  const [isSweeping, setIsSweeping] = useState(false);
  const [isExportingDatabase, setIsExportingDatabase] = useState(false);
  const [pollingSourceId, setPollingSourceId] = useState<string | null>(null);
  const [sweepFeedback, setSweepFeedback] = useState<{
    type: 'info' | 'error';
    message: string;
  } | null>(null);

  // Strictly in-memory admin bearer token (never stored in localStorage or baked via VITE_*)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [adminAuthConfigured, setAdminAuthConfigured] = useState<boolean>(false);
  const [privateDataLocked, setPrivateDataLocked] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);

  const fetchBriefingsForUser = useCallback(
    async (userId: string, tokenOverride?: string | null) => {
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : (adminToken ?? userToken);
      try {
        const res = await fetch(`/api/briefings/${encodeURIComponent(userId)}`, {
          headers: buildAuthHeaders(effectiveToken),
        });
        if (res.status === 401) {
          setPrivateDataLocked(true);
          setAdminAuthConfigured(true);
          return;
        }
        if (!res.ok) return;
        setPrivateDataLocked(false);
        const data = await res.json();
        if (data.distribution) {
          setServerDistribution(data.distribution as DistributionResult);
        }
        setServerWholePicture((data.wholePicture as PortfolioWholePicture) ?? null);
        if (data.profile) {
          setProfiles((prev) =>
            prev.map((p) => (p.id === data.profile.id ? (data.profile as UserProfile) : p))
          );
        }
      } catch {
        // Fallback to local deterministic evaluation if offline
      }
    },
    [adminToken, userToken]
  );

  const handleUserLogin = useCallback(async (userId: string, token: string) => {
    const res = await fetch('/api/auth/user-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: userId || undefined, userToken: token }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Invalid user access token.');
    }
    const data = await res.json();
    const resolvedUserId: string = data.profile?.id ?? userId;
    setAdminToken(null);
    setUserToken(token);
    if (resolvedUserId) {
      setActiveUserId(resolvedUserId);
    }
    if (data.profile) {
      setProfiles([data.profile as UserProfile]);
    }
    setInitialized(true);
    setPrivateDataLocked(false);
    setAuthPromptReason(null);
    if (resolvedUserId) {
      await fetchBriefingsForUser(resolvedUserId, token);
    }
  }, [fetchBriefingsForUser]);

  const handleGenerateUserToken = useCallback(
    async (userId: string): Promise<string> => {
      const res = await fetch('/api/auth/generate-token', {
        method: 'POST',
        headers: buildAuthHeaders(adminToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.userToken) {
        throw new Error(
          typeof data?.error === 'string' && data.error
            ? data.error
            : `Failed to issue token (HTTP ${res.status}).`
        );
      }
      return String(data.userToken);
    },
    [adminToken]
  );

  const openAuthPrompt = useCallback((reason: string) => {
    setAuthPromptReason(reason);
    setAdminAuthConfigured(true);
    setIsAuthModalOpen(true);
  }, []);

  const activeProfile: UserProfile = useMemo(() => {
    return (
      profiles.find((p) => p.id === activeUserId) ??
      profiles[0] ??
      DEFAULT_USER_PROFILE
    );
  }, [profiles, activeUserId]);

  const userSectors = useMemo(() => getProfileSectors(activeProfile), [activeProfile]);

  const syncServerState = useCallback(
    async (targetUserId?: string, tokenOverride?: string | null) => {
      const uid = targetUserId ?? activeUserId;
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : (adminToken ?? userToken);
      const authHeaders = buildAuthHeaders(effectiveToken);
      try {
        const [healthRes, poolRes, marketRes, sourcesRes, profilesRes, briefingsRes] =
          await Promise.all([
            fetch('/api/health'),
            fetch('/api/pool'),
            fetch('/api/market-context'),
            fetch('/api/sources'),
            fetch('/api/profiles', { headers: authHeaders }),
            fetch(`/api/briefings/${encodeURIComponent(uid)}`, { headers: authHeaders }),
          ]);

        if (healthRes.ok) {
          const healthData = await healthRes.json();
          if (healthData?.auth?.adminTokenConfigured) {
            setAdminAuthConfigured(true);
          }
        }

        if (poolRes.ok) {
          const poolData = await poolRes.json();
          if (Array.isArray(poolData.events) && poolData.events.length > 0) {
            setPoolEvents(poolData.events as CentralPoolEvent[]);
          }
          if (poolData.scheduler) {
            setScheduler(poolData.scheduler as SchedulerState);
          }
        }

        if (marketRes.ok) {
          const marketData = (await marketRes.json()) as MarketContextSnapshot;
          setMarketContext(marketData);
        }

        if (sourcesRes.ok) {
          const sourcesData = await sourcesRes.json();
          if (Array.isArray(sourcesData.sources)) {
            setSources(sourcesData.sources as SourceProviderStatus[]);
          }
          if (sourcesData.scheduler) {
            setScheduler(sourcesData.scheduler as SchedulerState);
          }
        }

        if (profilesRes.status === 401 || briefingsRes.status === 401) {
          setPrivateDataLocked(true);
          setAdminAuthConfigured(true);
        } else {
          setPrivateDataLocked(false);
        }

        if (profilesRes.ok) {
          const profilesData = await profilesRes.json();
          if (Array.isArray(profilesData.profiles) && profilesData.profiles.length > 0) {
            setProfiles(profilesData.profiles as UserProfile[]);
          }
        }

        if (briefingsRes.ok) {
          const bData = await briefingsRes.json();
          if (bData.distribution) {
            setServerDistribution(bData.distribution as DistributionResult);
          }
          setServerWholePicture((bData.wholePicture as PortfolioWholePicture) ?? null);
        }
      } catch {
        // Retain deterministic state if server is temporarily unreachable
      }
    },
    [activeUserId, adminToken, userToken]
  );

  // Hydrate durable SQLite Central Bible, isolated profiles, market context, and source health
  useEffect(() => {
    syncServerState(activeUserId);
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncServerState(activeUserId);
      }
    }, 45_000);
    return () => window.clearInterval(refreshTimer);
  }, [syncServerState, activeUserId]);

  const handleUnlockAdmin = async (candidateToken: string) => {
    const res = await fetch('/api/auth/verify', {
      headers: buildAuthHeaders(candidateToken),
    });
    if (res.status === 401) {
      throw new Error('Invalid admin token (401 Unauthorized). Check ADMIN_SWEEP_TOKEN and retry.');
    }
    if (!res.ok) {
      throw new Error(`Unable to verify token (HTTP ${res.status}).`);
    }
    setUserToken(null);
    setAdminToken(candidateToken);
    setPrivateDataLocked(false);
    setAuthPromptReason(null);
    await syncServerState(activeUserId, candidateToken);
  };

  const handleLockSession = () => {
    setAdminToken(null);
    setUserToken(null);
    setProfiles(SEED_USER_PROFILES);
    setServerDistribution(null);
    setServerWholePicture(null);
    void syncServerState(activeUserId, null);
  };

  const handleSelectProfile = (userId: string) => {
    setActiveUserId(userId);
    setSelectedBriefingId(null);
    setServerDistribution(null);
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, userId);
    } catch {
      // Ignore storage quota errors
    }
    fetchBriefingsForUser(userId);
  };

  // Persist to SQLite FIRST — never leave stale optimistic state behind if the server rejects the write
  const handleSaveProfile = async (updated: UserProfile) => {
    const res = await fetch(`/api/profiles/${encodeURIComponent(updated.id)}`, {
      method: 'PUT',
      headers: buildAuthHeaders(adminToken ?? userToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(updated),
    });

    if (res.status === 401) {
      openAuthPrompt('Admin or matching external user token is required to save profile changes.');
      throw new Error('Authentication required to save profile changes (401 Unauthorized).');
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof payload?.error === 'string' && payload.error
          ? payload.error
          : `Failed to save profile to SQLite (HTTP ${res.status}).`
      );
    }

    const persistedProfile = (payload.profile as UserProfile | undefined) ?? updated;
    setProfiles((prev) =>
      prev.map((p) => (p.id === persistedProfile.id ? persistedProfile : p))
    );
    setInitialized(true);
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, persistedProfile.id);
    } catch {
      // Non-fatal
    }
    if (payload.distribution) {
      setServerDistribution(payload.distribution as DistributionResult);
    }
  };

  // Prefer server-computed SQLite Two-Speed distribution; fallback cleanly to client engine
  const distribution = useMemo(
    () =>
      serverDistribution ??
      evaluateDistributionPolicy(
        poolEvents,
        activeProfile,
        undefined,
        undefined,
        deriveMarketRegimeSnapshot(marketContext)
      ),
    [serverDistribution, poolEvents, activeProfile, marketContext]
  );

  const handleRunSweep = async (sourceId?: string) => {
    if (isSweeping || pollingSourceId) return;

    if (sourceId) {
      setPollingSourceId(sourceId);
    } else {
      setIsSweeping(true);
      setActiveTab('briefings');
    }
    setSweepFeedback(null);

    try {
      const response = await fetch('/api/intelligence/sweep', {
        method: 'POST',
        headers: buildAuthHeaders(adminToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          priorities: activeProfile.priorities,
          sourceId,
          includeGemini: true,
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (response.status === 401) {
        openAuthPrompt('Admin bearer token is required to trigger an intelligence collection sweep.');
        setSweepFeedback({
          type: 'error',
          message: 'Admin token required to run a collection sweep. Unlock the admin session and retry.',
        });
        return;
      }

      if (!response.ok) {
        setSweepFeedback({
          type: 'error',
          message:
            payload?.error ||
            'Autonomous intelligence sweep could not complete. Existing SQLite Central Bible records remain intact.',
        });
        return;
      }

      if (Array.isArray(payload.events)) {
        setPoolEvents(payload.events as CentralPoolEvent[]);
      }
      if (payload.marketContext) {
        setMarketContext(payload.marketContext as MarketContextSnapshot);
      }
      if (Array.isArray(payload.sources)) {
        setSources(payload.sources as SourceProviderStatus[]);
      }
      if (payload.scheduler) {
        setScheduler(payload.scheduler as SchedulerState);
      }

      await fetchBriefingsForUser(activeUserId);

      const summary = payload.summary;
      if (summary) {
        const aiDetail =
          summary.aiStatus === 'quota-limited'
            ? 'Gemini AI enrichment skipped (quota exceeded); official RSS and market feeds updated normally.'
            : summary.aiStatus === 'unavailable' && typeof summary.note === 'string' && /gemini/i.test(summary.note)
              ? summary.note
              : '';
        setSweepFeedback({
          type: summary.trigger === 'single-source' && summary.aiStatus === 'unavailable' ? 'error' : 'info',
          message:
            summary.trigger === 'single-source' && aiDetail
              ? aiDetail
              : `${summary.sourcesSucceeded} of ${summary.sourcesTotal} live feeds synced · ${summary.addedCount} new filing${summary.addedCount === 1 ? '' : 's'} admitted · ${summary.deduplicatedCount} corroborated.${aiDetail ? ` ${aiDetail}` : ''}`.trim(),
        });
      }
    } catch {
      setSweepFeedback({
        type: 'error',
        message: 'Unable to reach the Guardian Angel collection server. Please retry shortly.',
      });
    } finally {
      setIsSweeping(false);
      setPollingSourceId(null);
    }
  };

  const handleUpdateScheduler = async (patch: {
    enabled?: boolean;
    intervalMinutes?: number;
  }) => {
    try {
      const response = await fetch('/api/scheduler', {
        method: 'POST',
        headers: buildAuthHeaders(adminToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      });
      if (response.status === 401) {
        openAuthPrompt('Admin bearer token is required to update scheduler settings.');
        setSweepFeedback({
          type: 'error',
          message: 'Admin token required to modify scheduler settings.',
        });
        return;
      }
      if (response.ok) {
        const updated = (await response.json()) as SchedulerState;
        setScheduler(updated);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  const handleExportDatabase = async () => {
    if (isExportingDatabase) return;
    setIsExportingDatabase(true);
    try {
      const response = await fetch('/api/database/export', {
        headers: buildAuthHeaders(adminToken),
      });
      if (response.status === 401) {
        openAuthPrompt(
          'Master Admin authorization (ADMIN_SWEEP_TOKEN) is required to export all SQLite database tables.'
        );
        setSweepFeedback({
          type: 'error',
          message: 'Master Admin token required to export all database data.',
        });
        return;
      }
      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        setSweepFeedback({
          type: 'error',
          message:
            typeof errPayload?.error === 'string' && errPayload.error
              ? errPayload.error
              : `Database export failed (HTTP ${response.status}).`,
        });
        return;
      }

      const rawJson = await response.text();
      const disposition = response.headers.get('content-disposition') ?? '';
      const filenameMatch = disposition.match(/filename="([^"]+)"/i);
      const fallbackDate = new Date().toISOString().slice(0, 10);
      const filename =
        filenameMatch?.[1] ?? `guardian-angel-database-export-${fallbackDate}.json`;

      const blob = new Blob([rawJson], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      try {
        const parsed = JSON.parse(rawJson) as { tableCount?: number; totalRows?: number };
        setSweepFeedback({
          type: 'info',
          message: `Exported ${parsed.tableCount ?? 'all'} database tables (${parsed.totalRows ?? 0} total rows) to ${filename}.`,
        });
      } catch {
        setSweepFeedback({
          type: 'info',
          message: `Exported full database snapshot to ${filename}.`,
        });
      }
    } catch {
      setSweepFeedback({
        type: 'error',
        message: 'Unable to reach the server to export database data.',
      });
    } finally {
      setIsExportingDatabase(false);
    }
  };

  const handleInspectPoolEvent = (eventId: string) => {
    setSelectedPoolEventId(eventId);
    setActiveTab('pool');
  };

  const handleOpenBriefingFromPool = (eventId: string) => {
    setSelectedBriefingId(`briefing-${eventId}`);
    setActiveTab('briefings');
  };

  const handleJumpToUserBriefing = (userId: string, eventId?: string) => {
    if (userId !== activeUserId) {
      handleSelectProfile(userId);
    }
    setSelectedBriefingId(eventId ? `briefing-${eventId}` : null);
    setActiveTab('briefings');
  };

  if (!initialized) {
    return (
      <>
        <Suspense fallback={<ViewLoadingFallback />}>
          <OnboardingView
            initialProfile={activeProfile}
            onComplete={(configured) => {
              handleSaveProfile({ ...configured, id: activeProfile.id }).catch(() => {
                setInitialized(true);
              });
              setActiveTab('briefings');
            }}
          />
        </Suspense>
        <AdminAuthModal
          open={isAuthModalOpen}
          isUnlocked={Boolean(adminToken || userToken)}
          authRole={adminToken ? 'admin' : userToken ? 'user' : null}
          adminAuthConfigured={adminAuthConfigured}
          reason={authPromptReason}
          profiles={profiles}
          activeUserId={activeUserId}
          onClose={() => setIsAuthModalOpen(false)}
          onUnlock={handleUnlockAdmin}
          onLock={handleLockSession}
          onUserLogin={handleUserLogin}
          onGenerateUserToken={handleGenerateUserToken}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F6F1] text-[#181715]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        profiles={profiles}
        activeProfile={activeProfile}
        onSelectProfile={handleSelectProfile}
        onRunSweep={() => handleRunSweep()}
        isSweeping={isSweeping}
        adminUnlocked={Boolean(adminToken || userToken)}
        adminAuthConfigured={adminAuthConfigured}
        authRole={adminToken ? 'admin' : userToken ? 'user' : null}
        onOpenAdminAuth={() => {
          setAuthPromptReason(null);
          setIsAuthModalOpen(true);
        }}
      />

      {privateDataLocked && (
        <div className="border-b border-[#E2DDD5] bg-white">
          <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#44403C]">
              Per-user stake profiles and personalized briefings are protected in production. Unlock
              with the server admin token (kept in memory only) to load live SQLite briefings and
              save changes.
            </span>
            <button
              type="button"
              onClick={() =>
                openAuthPrompt(
                  'Unlock with ADMIN_SWEEP_TOKEN to access private per-user briefings, portfolio history, and profile writes.'
                )
              }
              className="h-8 px-3 text-xs font-medium text-white bg-[#1B3B6F] hover:bg-[#142D57] rounded-md whitespace-nowrap cursor-pointer"
            >
              Unlock Private Briefings
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {sweepFeedback && activeTab !== 'briefings' && !isSweeping && (
          <div className="max-w-[1400px] mx-auto px-5 sm:px-8 pt-6">
            <div
              role={sweepFeedback.type === 'error' ? 'alert' : 'status'}
              className={`rounded-md px-5 py-3.5 border flex items-start justify-between gap-4 text-sm ${
                sweepFeedback.type === 'error'
                  ? 'bg-[#FEF2F2] border-[#9B1C1C]/30 text-[#7F1D1D]'
                  : 'bg-white border-[#1D5B3F]/30 text-[#181715]'
              }`}
            >
              <p>{sweepFeedback.message}</p>
              <button
                type="button"
                onClick={() => setSweepFeedback(null)}
                aria-label="Dismiss notice"
                className="text-[#57534E] hover:text-[#181715] p-0.5 cursor-pointer shrink-0 text-xs font-medium"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeTab === 'briefings' && (
          <BriefingsView
            distribution={distribution}
            poolEvents={poolEvents}
            profiles={profiles}
            activeProfile={activeProfile}
            onSelectProfile={handleSelectProfile}
            marketContext={marketContext}
            scheduler={scheduler}
            onToggleScheduler={() =>
              handleUpdateScheduler({ enabled: !(scheduler?.enabled ?? true) })
            }
            selectedBriefingId={selectedBriefingId}
            onSelectBriefing={setSelectedBriefingId}
            onInspectPoolEvent={handleInspectPoolEvent}
            sweepFeedback={sweepFeedback}
            onDismissFeedback={() => setSweepFeedback(null)}
            isSweeping={isSweeping}
            wholePicture={
              serverWholePicture?.userId === activeProfile.id ? serverWholePicture : null
            }
          />
        )}

        {activeTab === 'pool' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <CentralPoolView
              poolEvents={poolEvents}
              distribution={distribution}
              userProfile={activeProfile}
              profiles={profiles}
              userSectors={userSectors}
              marketContext={marketContext}
              sources={sources}
              scheduler={scheduler}
              pollingSourceId={pollingSourceId}
              onPollSource={(sourceId) => handleRunSweep(sourceId)}
              onUpdateScheduler={handleUpdateScheduler}
              selectedEventId={selectedPoolEventId}
              onSelectEvent={setSelectedPoolEventId}
              onOpenBriefing={handleOpenBriefingFromPool}
              onJumpToUserBriefing={handleJumpToUserBriefing}
              onExportDatabase={handleExportDatabase}
              isExportingDatabase={isExportingDatabase}
            />
          </Suspense>
        )}

        {activeTab === 'priorities' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <PrioritiesView
              profile={activeProfile}
              profiles={profiles}
              onSelectProfile={handleSelectProfile}
              poolEvents={poolEvents}
              onSaveProfile={handleSaveProfile}
            />
          </Suspense>
        )}

        {activeTab === 'reviews' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <QualityReviewsView
              profiles={profiles}
              activeProfile={activeProfile}
              poolEvents={poolEvents}
              marketContext={marketContext}
              adminToken={adminToken ?? userToken}
              onOpenAdminAuth={openAuthPrompt}
              onExportDatabase={handleExportDatabase}
              isExportingDatabase={isExportingDatabase}
            />
          </Suspense>
        )}

        {activeTab === 'architecture' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <ArchitectureView />
          </Suspense>
        )}
      </main>

      <AdminAuthModal
        open={isAuthModalOpen}
        isUnlocked={Boolean(adminToken || userToken)}
        authRole={adminToken ? 'admin' : userToken ? 'user' : null}
        adminAuthConfigured={adminAuthConfigured}
        reason={authPromptReason}
        profiles={profiles}
        activeUserId={activeUserId}
        onClose={() => setIsAuthModalOpen(false)}
        onUnlock={handleUnlockAdmin}
        onLock={handleLockSession}
        onUserLogin={handleUserLogin}
        onGenerateUserToken={handleGenerateUserToken}
      />

      <footer className="border-t border-[#E2DDD5] bg-[#F8F6F1] mt-16">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#78716C]">
          <span>Guardian Angel — Personal Financial &amp; Geopolitical Intelligence System</span>
          <span>
            The world moves. Guardian Angel watches. · Intelligence, not advice.
          </span>
        </div>
      </footer>
    </div>
  );
}
