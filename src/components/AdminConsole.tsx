import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Home,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  adminLogin,
  clearSavedAdminPassword,
  deleteAdminPerson,
  downloadAdminCsv,
  fetchAdminOverview,
  fetchAdminPayments,
  fetchAdminPeople,
  fetchAdminPersonDetail,
  fetchAdminReferrals,
  fetchAdminSettings,
  fetchAdminUsers,
  fetchPublicHealth,
  fetchVersionInfo,
  getRememberPreference,
  getSavedAdminPassword,
  resetAdminTestData,
  saveAdminPassword,
  saveRememberPreference,
  updateAdminPersonMeta,
  updateAdminReferralStatus,
  updateAdminSettings,
  updateAdminUserCredits,
  type AdminExportType,
  type AdminOverviewResponse,
  type AdminPayment,
  type AdminPaymentStatusFilter,
  type AdminPeopleFilter,
  type AdminPeopleSort,
  type AdminPersonDetail,
  type AdminPersonRow,
  type AdminReferral,
  type AdminReferralStatusFilter,
  type AdminSettingsResponse,
  type AdminTag,
  type AdminUser,
  type AiModelTier,
  type PublicHealthResponse,
  type VersionInfoResponse,
} from '../lib/adminApi';
import { AdminPersonInspector } from './AdminPersonInspector';
import { VisaTrialLogo } from './VisaTrialLogo';

interface AdminConsoleProps {
  onExitToSite?: () => void;
}

type AdminTab = 'home' | 'people' | 'money' | 'settings';
type MoneySubTab = 'payments' | 'referrals' | 'credits';

interface ToastState {
  id: number;
  tone: 'success' | 'error' | 'info';
  text: string;
}

const NAV_ITEMS: ReadonlyArray<{ id: AdminTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'people', label: 'People', icon: Users },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PEOPLE_FILTERS: ReadonlyArray<{ id: AdminPeopleFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'leads', label: 'Leads' },
  { id: 'reached_checkout', label: 'Reached Pay' },
  { id: 'flagged', label: 'Flagged' },
  { id: 'incomplete', label: 'Incomplete' },
];

const PAYMENT_FILTERS: ReadonlyArray<{ id: AdminPaymentStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'pending', label: 'Pending' },
  { id: 'failed', label: 'Failed' },
];

const REFERRAL_FILTERS: ReadonlyArray<{ id: AdminReferralStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'paid', label: 'Paid' },
];

const EXPORTS: ReadonlyArray<{ id: AdminExportType; label: string; hint: string }> = [
  { id: 'users', label: 'Users', hint: 'Accounts, credits, referral codes' },
  { id: 'payments', label: 'Payments', hint: 'Amounts, references, status' },
  { id: 'leads', label: 'Leads', hint: 'Captured emails and risk flags' },
  { id: 'referrals', label: 'Referrals', hint: 'Commissions and payouts' },
  { id: 'sessions', label: 'Trials', hint: 'Interviews, modes, scores' },
  { id: 'telemetry', label: 'Activity Log', hint: 'Raw event stream for analysis' },
];

function formatNgn(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₦${safe.toLocaleString('en-NG', { maximumFractionDigits: safe % 1 === 0 ? 0 : 2 })}`;
}

function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(2)}`;
}

function formatMinor(amountMinor: number, currency: string): string {
  const major = (Number.isFinite(amountMinor) ? amountMinor : 0) / 100;
  return (currency || 'USD').toUpperCase() === 'NGN' ? formatNgn(major) : formatUsd(major);
}

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function initialsOf(name: string): string {
  const clean = name.replace(/^(Visitor #|#)/i, '').trim();
  if (!clean) return 'VT';
  if (clean.includes('@')) return clean.slice(0, 2).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function badgeClasses(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') return 'border-[#10B981]/25 bg-[#10B981]/10 text-[#34D399]';
  if (tone === 'amber') return 'border-[#F59E0B]/25 bg-[#F59E0B]/10 text-[#FBBF24]';
  if (tone === 'red') return 'border-[#EF4444]/25 bg-[#EF4444]/10 text-[#F87171]';
  return 'border-white/[0.08] bg-white/[0.04] text-[#A1A1AA]';
}

function dotClasses(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') return 'bg-[#10B981]';
  if (tone === 'amber') return 'bg-[#F59E0B]';
  if (tone === 'red') return 'bg-[#EF4444]';
  return 'bg-[#71717A]';
}

function errMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message.trim() ? err.message : fallback;
}

export function AdminConsole({ onExitToSite }: AdminConsoleProps) {
  const [password, setPassword] = useState<string>('');
  const [loginInput, setLoginInput] = useState<string>('');
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState<boolean>(() => getRememberPreference());
  const [bootChecking, setBootChecking] = useState<boolean>(() => Boolean(getSavedAdminPassword()));
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('home');
  const [moneySubTab, setMoneySubTab] = useState<MoneySubTab>('payments');
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastCounter = useRef(0);

  // Home data
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [showFunnel, setShowFunnel] = useState(true);

  // People data
  const [peopleFilter, setPeopleFilter] = useState<AdminPeopleFilter>('all');
  const [peopleSort, setPeopleSort] = useState<AdminPeopleSort>('newest');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [people, setPeople] = useState<AdminPersonRow[]>([]);
  const [peopleTotal, setPeopleTotal] = useState(0);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [inspectorKey, setInspectorKey] = useState<string | null>(null);
  const [inspectorDetail, setInspectorDetail] = useState<AdminPersonDetail | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // Money data
  const [paymentFilter, setPaymentFilter] = useState<AdminPaymentStatusFilter>('all');
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [referralFilter, setReferralFilter] = useState<AdminReferralStatusFilter>('all');
  const [referrals, setReferrals] = useState<AdminReferral[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [moneyLoading, setMoneyLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyReferralId, setBusyReferralId] = useState<string | null>(null);

  // Settings data
  const [settings, setSettings] = useState<AdminSettingsResponse | null>(null);
  const [publicHealth, setPublicHealth] = useState<PublicHealthResponse | null>(null);
  const [versionInfo, setVersionInfo] = useState<VersionInfoResponse | null>(null);
  const [savingTier, setSavingTier] = useState(false);
  const [exportingType, setExportingType] = useState<AdminExportType | null>(null);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const pushToast = useCallback((tone: ToastState['tone'], text: string) => {
    const id = ++toastCounter.current;
    setToast({ id, tone, text });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3200);
  }, []);

  const handleAuthFail = useCallback((err: unknown) => {
    if (err instanceof AdminApiError && err.status === 401) {
      clearSavedAdminPassword();
      setPassword('');
      setAuthError('Session expired. Please sign in again.');
      return true;
    }
    return false;
  }, []);

  const loadHome = useCallback(
    async (pw: string) => {
      try {
        const res = await fetchAdminOverview(pw);
        setOverview(res);
      } catch (err) {
        if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not load overview.'));
      }
    },
    [handleAuthFail, pushToast],
  );

  const loadPeople = useCallback(
    async (pw: string, filter = peopleFilter, sort = peopleSort, q = peopleQuery) => {
      setPeopleLoading(true);
      try {
        const res = await fetchAdminPeople(pw, { filter, sort, q });
        setPeople(res.people);
        setPeopleTotal(res.total);
      } catch (err) {
        if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not load people.'));
      } finally {
        setPeopleLoading(false);
      }
    },
    [peopleFilter, peopleSort, peopleQuery, handleAuthFail, pushToast],
  );

  const loadMoney = useCallback(
    async (pw: string) => {
      setMoneyLoading(true);
      try {
        const [payRes, refRes, userRes] = await Promise.all([
          fetchAdminPayments(pw, { status: paymentFilter, q: '' }),
          fetchAdminReferrals(pw, { status: referralFilter }),
          fetchAdminUsers(pw, { q: userQuery }),
        ]);
        setPayments(payRes.payments);
        setReferrals(refRes.referrals);
        setUsers(userRes.users);
      } catch (err) {
        if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not load money data.'));
      } finally {
        setMoneyLoading(false);
      }
    },
    [paymentFilter, referralFilter, userQuery, handleAuthFail, pushToast],
  );

  const loadSettings = useCallback(
    async (pw: string) => {
      try {
        const [s, h, v] = await Promise.all([
          fetchAdminSettings(pw),
          fetchPublicHealth().catch(() => null),
          fetchVersionInfo().catch(() => null),
        ]);
        setSettings(s);
        setPublicHealth(h);
        setVersionInfo(v);
      } catch (err) {
        if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not load settings.'));
      }
    },
    [handleAuthFail, pushToast],
  );

  // Auto-login from saved localStorage passcode
  useEffect(() => {
    const saved = getSavedAdminPassword();
    if (!saved) {
      return;
    }
    let cancelled = false;
    adminLogin(saved)
      .then(() => {
        if (cancelled) return;
        setPassword(saved);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof AdminApiError && err.status === 401) {
          clearSavedAdminPassword();
        }
        setAuthError(errMsg(err, 'Saved password rejected.'));
      })
      .finally(() => {
        if (!cancelled) setBootChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tab data loaders (run via microtask timer so React hooks lint stays spotless)
  useEffect(() => {
    if (!password) return;
    const id = window.setTimeout(() => {
      if (activeTab === 'home') void loadHome(password);
      else if (activeTab === 'people') void loadPeople(password, peopleFilter, peopleSort, peopleQuery);
      else if (activeTab === 'money') void loadMoney(password);
      else if (activeTab === 'settings') void loadSettings(password);
    }, 0);
    return () => window.clearTimeout(id);
  }, [password, activeTab, peopleFilter, peopleSort, peopleQuery, paymentFilter, referralFilter, userQuery, loadHome, loadPeople, loadMoney, loadSettings]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = loginInput.trim();
    if (!cleaned) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await adminLogin(cleaned);
      saveRememberPreference(remember);
      if (remember) saveAdminPassword(cleaned);
      else clearSavedAdminPassword();
      setPassword(cleaned);
      setLoginInput('');
      void loadHome(cleaned);
    } catch (err) {
      setAuthError(errMsg(err, 'Incorrect admin password.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    clearSavedAdminPassword();
    setPassword('');
    setOverview(null);
    setPeople([]);
    setInspectorKey(null);
    setInspectorDetail(null);
    pushToast('info', 'Signed out.');
  };

  const handleRefresh = async () => {
    if (!password) return;
    setRefreshing(true);
    try {
      if (activeTab === 'home') await loadHome(password);
      else if (activeTab === 'people') await loadPeople(password);
      else if (activeTab === 'money') await loadMoney(password);
      else await loadSettings(password);
      pushToast('success', 'Refreshed.');
    } finally {
      setRefreshing(false);
    }
  };

  const openInspector = async (key: string) => {
    if (!password) return;
    setInspectorKey(key);
    setInspectorDetail(null);
    setInspectorLoading(true);
    try {
      const detail = await fetchAdminPersonDetail(password, key);
      setInspectorDetail(detail);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not load person details.'));
      setInspectorKey(null);
    } finally {
      setInspectorLoading(false);
    }
  };

  const handleSaveMeta = async (key: string, tag: AdminTag, note: string) => {
    try {
      await updateAdminPersonMeta(password, key, { tag, adminNote: note });
      pushToast('success', 'Saved note.');
      await Promise.all([
        fetchAdminPersonDetail(password, key).then(setInspectorDetail),
        loadPeople(password),
      ]);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not save note.'));
    }
  };

  const handleDeletePerson = async (key: string) => {
    if (deletingKey) return;
    setDeletingKey(key);
    try {
      await deleteAdminPerson(password, key);
      setConfirmDeleteKey(null);
      if (inspectorKey === key) {
        setInspectorKey(null);
        setInspectorDetail(null);
      }
      pushToast('success', 'Deleted.');
      await Promise.all([loadPeople(password), loadHome(password)]);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not delete person.'));
    } finally {
      setDeletingKey(null);
    }
  };

  const handleAdjustCredits = async (
    userId: string,
    payload: { delta?: number; credits?: number; tier?: string },
  ) => {
    if (busyUserId) return;
    setBusyUserId(userId);
    try {
      await updateAdminUserCredits(password, userId, payload);
      pushToast('success', 'Credits updated.');
      if (inspectorKey) {
        const refreshed = await fetchAdminPersonDetail(password, inspectorKey);
        setInspectorDetail(refreshed);
      }
      if (activeTab === 'money') await loadMoney(password);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not update credits.'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleReferralStatus = async (id: string, next: 'pending' | 'paid') => {
    if (busyReferralId) return;
    setBusyReferralId(id);
    try {
      await updateAdminReferralStatus(password, id, next);
      pushToast('success', next === 'paid' ? 'Marked paid.' : 'Marked pending.');
      await Promise.all([loadMoney(password), loadHome(password)]);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not update referral.'));
    } finally {
      setBusyReferralId(null);
    }
  };

  const handleTierToggle = async (next: AiModelTier) => {
    setSavingTier(true);
    try {
      const res = await updateAdminSettings(password, next);
      setSettings({ ai_model_tier: res.ai_model_tier, updated_at: res.updated_at });
      pushToast('success', `AI set to ${next === 'free' ? 'Free models' : 'Paid models'}.`);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Could not update AI tier.'));
    } finally {
      setSavingTier(false);
    }
  };

  const handleExport = async (type: AdminExportType) => {
    setExportingType(type);
    try {
      const file = await downloadAdminCsv(password, type);
      pushToast('success', `Downloaded ${file}`);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Export failed.'));
    } finally {
      setExportingType(null);
    }
  };

  const handleResetTestData = async () => {
    if (resetConfirmText !== 'DELETE') return;
    setResetBusy(true);
    try {
      await resetAdminTestData(password, resetConfirmText);
      setResetConfirmText('');
      pushToast('success', 'All test/user data cleared. Settings & assets preserved.');
      await Promise.all([loadHome(password), loadPeople(password), loadMoney(password)]);
    } catch (err) {
      if (!handleAuthFail(err)) pushToast('error', errMsg(err, 'Reset failed.'));
    } finally {
      setResetBusy(false);
    }
  };

  const jumpToPeopleFilter = (filter: AdminPeopleFilter) => {
    setPeopleFilter(filter);
    setActiveTab('people');
  };

  // Boot spinner while checking saved passcode
  if (bootChecking) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] text-[#F5F5F7]">
        <Loader2 className="h-6 w-6 animate-spin text-[#A1A1AA]" />
        <p className="mt-3 text-[13px] text-[#8E8E93]">Checking admin session...</p>
      </div>
    );
  }

  // Login Gate
  if (!password) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 font-sans text-[#F5F5F7]">
        <div className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#101013] p-6 shadow-2xl">
          <div className="flex items-center gap-2.5">
            <VisaTrialLogo size={24} />
            <div>
              <h1 className="text-[16px] font-bold tracking-[-0.02em] text-white">VisaTrial Admin</h1>
              <p className="text-[12px] text-[#8E8E93]">Founder command center</p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div className="relative">
              <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#71717A]" />
              <input
                type={showPass ? 'text' : 'password'}
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="Admin password"
                autoComplete="current-password"
                className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#08080A] pr-10 pl-10 text-[14px] text-white placeholder:text-[#636366] focus:border-white/25 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#71717A] hover:text-white"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[#A1A1AA]">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-[#08080A]"
              />
              <span>Remember on this device</span>
            </label>

            {authError && (
              <p className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-950/35 px-3 py-2 text-[12.5px] text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-[14px] font-semibold text-black transition-all hover:bg-[#F5F5F7] disabled:opacity-50"
            >
              {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>Unlock Admin</span>}
            </button>
          </form>

          {onExitToSite && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={onExitToSite}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#71717A] transition-colors hover:text-[#D4D4D8]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to VisaTrial</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const stats = overview?.stats;
  const pendingAlerts = (stats?.pendingReferrals ?? 0) + (stats?.stuckCheckouts ?? 0) + (stats?.pendingPayments ?? 0);

  return (
    <div className="flex min-h-[100dvh] bg-[#050507] font-sans text-[#F5F5F7]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-white/[0.07] bg-[#0A0A0D] lg:flex">
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-5 py-4">
          <VisaTrialLogo size={22} />
          <span className="text-[14px] font-bold tracking-[-0.02em] text-white">VisaTrial</span>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#10B981]/25 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            Live
          </span>
        </div>

        <nav aria-label="Admin sections" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.07] p-3">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] text-[#8E8E93] transition-colors hover:bg-white/[0.04] hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Minimal Top Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.07] bg-[#050507]/95 px-4 py-3 backdrop-blur-md lg:px-7">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 lg:hidden">
              <VisaTrialLogo size={20} />
              <span className="text-[14px] font-bold tracking-[-0.02em] text-white">Admin</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/25 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Live
              </span>
            </div>
            <h1 className="hidden text-[17px] font-bold capitalize tracking-[-0.02em] text-white lg:block">
              {activeTab}
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              aria-label="Refresh"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-[#A1A1AA] transition-colors hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => (onExitToSite ? onExitToSite() : window.location.assign('/'))}
              aria-label="Open live site"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-[#A1A1AA] transition-colors hover:text-white"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-[#A1A1AA] transition-colors hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 lg:px-7 lg:pt-6 lg:pb-10">
          {/* TAB 1: HOME */}
          {activeTab === 'home' && (
            <div className="space-y-4">
              {/* Hero Revenue Card */}
              <div className="rounded-2xl border border-white/[0.1] bg-gradient-to-br from-[#17171C] via-[#111115] to-[#0B0B0E] p-5 shadow-xl">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium uppercase tracking-[0.1em] text-[#8E8E93]">
                      Confirmed Revenue
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[26px] font-bold tracking-[-0.03em] text-white sm:text-[32px]">
                        {formatUsd(stats?.revenueUsd ?? 0)}
                      </span>
                      <span className="font-mono text-[15px] font-semibold text-[#A1A1AA] sm:text-[16px]">
                        + {formatNgn(stats?.revenueNgn ?? 0)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12.5px] text-[#8E8E93]">
                      {stats?.paidUsers ?? 0} paid · {stats?.totalVisitors ?? 0} visitors · {stats?.conversionRatePct ?? 0}% conversion
                    </p>
                  </div>

                  {pendingAlerts > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if ((stats?.pendingReferrals ?? 0) > 0) {
                          setMoneySubTab('referrals');
                          setActiveTab('money');
                        } else if ((stats?.pendingPayments ?? 0) > 0) {
                          setPaymentFilter('pending');
                          setMoneySubTab('payments');
                          setActiveTab('money');
                        } else {
                          jumpToPeopleFilter('reached_checkout');
                        }
                      }}
                      className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-1 text-[11px] font-semibold text-[#FBBF24]"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      <span>{pendingAlerts} to check</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 2×2 Clickable KPI Grid */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  {
                    label: 'Started',
                    value: stats?.totalVisitors ?? stats?.totalSessions ?? 0,
                    sub: `${stats?.totalSessions ?? 0} trial files`,
                    onClick: () => jumpToPeopleFilter('all'),
                  },
                  {
                    label: 'Flagged',
                    value: overview?.funnel?.find((f) => f.key === 'verdict')?.count ?? 0,
                    sub: 'Saw officer flag',
                    onClick: () => jumpToPeopleFilter('flagged'),
                  },
                  {
                    label: 'Contacts',
                    value: stats?.totalLeads ?? 0,
                    sub: 'Emails captured',
                    onClick: () => jumpToPeopleFilter('leads'),
                  },
                  {
                    label: 'Paid',
                    value: stats?.paidUsers ?? 0,
                    sub: `${stats?.paymentsCount ?? 0} orders`,
                    onClick: () => jumpToPeopleFilter('paid'),
                  },
                ].map((tile) => (
                  <button
                    key={tile.label}
                    type="button"
                    onClick={tile.onClick}
                    className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 text-left transition-colors hover:border-white/20"
                  >
                    <p className="text-[12px] text-[#8E8E93]">{tile.label}</p>
                    <p className="mt-1 font-mono text-[24px] font-bold text-white">{tile.value}</p>
                    <p className="mt-0.5 text-[11.5px] text-[#71717A]">{tile.sub}</p>
                  </button>
                ))}
              </div>

              {/* Conditional Needs Attention Card */}
              {pendingAlerts > 0 && (
                <section className="rounded-2xl border border-[#F59E0B]/25 bg-[#F59E0B]/[0.06] p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#FBBF24]">
                    Needs Attention
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {(stats?.pendingReferrals ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoneySubTab('referrals');
                          setActiveTab('money');
                        }}
                        className="flex w-full items-center justify-between rounded-xl bg-black/30 px-3.5 py-2.5 text-left text-[13px] text-white"
                      >
                        <span>
                          {stats?.pendingReferrals} referral payout{stats?.pendingReferrals === 1 ? '' : 's'} waiting
                        </span>
                        <ArrowRight className="h-4 w-4 text-[#FBBF24]" />
                      </button>
                    )}
                    {(stats?.pendingPayments ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentFilter('pending');
                          setMoneySubTab('payments');
                          setActiveTab('money');
                        }}
                        className="flex w-full items-center justify-between rounded-xl bg-black/30 px-3.5 py-2.5 text-left text-[13px] text-white"
                      >
                        <span>
                          {stats?.pendingPayments} pending payment{stats?.pendingPayments === 1 ? '' : 's'} to verify
                        </span>
                        <ArrowRight className="h-4 w-4 text-[#FBBF24]" />
                      </button>
                    )}
                    {(stats?.stuckCheckouts ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => jumpToPeopleFilter('reached_checkout')}
                        className="flex w-full items-center justify-between rounded-xl bg-black/30 px-3.5 py-2.5 text-left text-[13px] text-white"
                      >
                        <span>
                          {stats?.stuckCheckouts} visitor{stats?.stuckCheckouts === 1 ? '' : 's'} reached checkout without paying
                        </span>
                        <ArrowRight className="h-4 w-4 text-[#FBBF24]" />
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* Where People Stop (Horizontal Drop-off Bars) */}
              {overview?.funnel && overview.funnel.length > 0 && (
                <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                  <button
                    type="button"
                    onClick={() => setShowFunnel((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <div>
                      <h2 className="text-[14px] font-bold text-white">Where People Stop</h2>
                      {overview.biggestDrop && overview.biggestDrop.dropCount > 0 && (
                        <p className="mt-0.5 text-[12px] text-[#FBBF24]">
                          Biggest drop: {overview.biggestDrop.fromLabel} → {overview.biggestDrop.toLabel} (−{overview.biggestDrop.dropPct}%)
                        </p>
                      )}
                    </div>
                    {showFunnel ? (
                      <ChevronUp className="h-4 w-4 text-[#8E8E93]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#8E8E93]" />
                    )}
                  </button>

                  {showFunnel && (
                    <div className="mt-4 space-y-2.5">
                      {overview.funnel.map((step) => (
                        <div key={step.key} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="flex items-center gap-1.5 text-[#E4E4E7]">
                              <span>{step.label}</span>
                              {step.isBiggestDrop && (
                                <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F87171]">
                                  #1 drop
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-[#A1A1AA]">
                              {step.count} ({step.pctOfLanding}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              className={`h-full rounded-full transition-all ${
                                step.isBiggestDrop
                                  ? 'bg-[#EF4444]'
                                  : step.key === 'paid'
                                    ? 'bg-[#10B981]'
                                    : 'bg-white/80'
                              }`}
                              style={{ width: `${Math.max(step.count > 0 ? 4 : 0, step.pctOfLanding)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Recent Visitors / Leads */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[14px] font-bold text-white">Recent Activity</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('people')}
                    className="text-[12px] font-medium text-[#A1A1AA] hover:text-white"
                  >
                    See all →
                  </button>
                </div>

                {(!overview?.recentPeople || overview.recentPeople.length === 0) ? (
                  <p className="mt-3 text-[13px] text-[#71717A]">
                    No visitors recorded yet. As soon as people open VisaTrial, their journeys appear here.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-white/[0.06]">
                    {overview.recentPeople.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => void openInspector(p.key)}
                        className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-white/[0.02]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-white">
                            {p.displayName}
                          </p>
                          <p className="truncate text-[11.5px] text-[#71717A]">
                            {[p.country, p.deviceSummary, p.referrerSource].filter(Boolean).join(' · ') || 'Direct visit'}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badgeClasses(p.status.tone)}`}>
                            {p.status.label}
                          </span>
                          <p className="mt-0.5 text-[10.5px] text-[#636366]">{timeAgo(p.updatedAt)}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: PEOPLE */}
          {activeTab === 'people' && (
            <div className="space-y-3.5">
              {/* Search & Sort */}
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#71717A]" />
                  <input
                    type="search"
                    value={peopleQuery}
                    onChange={(e) => setPeopleQuery(e.target.value)}
                    placeholder="Search email, country, visa, note..."
                    className="h-10 w-full rounded-xl border border-white/[0.1] bg-[#101013] pr-8 pl-9 text-[13px] text-white placeholder:text-[#636366] focus:border-white/25 focus:outline-none"
                  />
                  {peopleQuery && (
                    <button
                      type="button"
                      onClick={() => setPeopleQuery('')}
                      aria-label="Clear search"
                      className="absolute inset-y-0 right-1 flex w-8 items-center justify-center text-[#71717A] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Sort people"
                  value={peopleSort}
                  onChange={(e) => setPeopleSort(e.target.value as AdminPeopleSort)}
                  className="h-10 shrink-0 rounded-xl border border-white/[0.1] bg-[#101013] px-2.5 text-[12.5px] text-[#E4E4E7] focus:outline-none"
                >
                  <option value="newest">Newest</option>
                  <option value="furthest">Furthest</option>
                  <option value="highest_score">Top Score</option>
                  <option value="highest_paid">Highest Paid</option>
                </select>
              </div>

              {/* Scrollable Filter Pills */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {PEOPLE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPeopleFilter(f.id)}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      peopleFilter === f.id
                        ? 'border-white bg-white text-black'
                        : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <p className="text-[12px] text-[#71717A]">
                {peopleLoading ? 'Loading...' : `${peopleTotal} ${peopleTotal === 1 ? 'person' : 'people'}`}
              </p>

              {/* People Cards */}
              {!peopleLoading && people.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-8 text-center text-[13px] text-[#71717A]">
                  No visitors match this filter yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {people.map((person) => {
                    const confirming = confirmDeleteKey === person.key;
                    const deleting = deletingKey === person.key;
                    return (
                      <article
                        key={person.key}
                        className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 transition-colors hover:border-white/20"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void openInspector(person.key)}
                            className="flex min-w-0 flex-1 items-start gap-3 text-left"
                          >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] font-mono text-[12px] font-bold text-white">
                              {initialsOf(person.displayName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-[14px] font-semibold text-white">
                                  {person.displayName}
                                </p>
                                <span className="shrink-0 text-[11px] text-[#71717A]">
                                  {timeAgo(person.updatedAt)}
                                </span>
                              </div>

                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {person.visaBadge && (
                                  <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#E4E4E7]">
                                    {person.visaBadge}
                                  </span>
                                )}
                                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badgeClasses(person.status.tone)}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(person.status.tone)}`} />
                                  {person.status.label}
                                </span>
                                {person.tag && person.tag !== 'none' && (
                                  <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10.5px] capitalize text-[#D4D4D8]">
                                    {person.tag.replaceAll('_', ' ')}
                                  </span>
                                )}
                              </div>

                              <p className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-[#A1A1AA]">
                                {person.summary}
                              </p>
                            </div>
                          </button>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2 pl-[52px] text-[11.5px] text-[#71717A]">
                          <span className="truncate">
                            {[person.country, person.deviceSummary, person.referrerSource].filter(Boolean).join(' · ') || 'Direct visit'}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            {person.hasPaid && (
                              <span className="font-mono font-semibold text-[#34D399]">
                                {person.paidUsd > 0 ? formatUsd(person.paidUsd) : ''}
                                {person.paidUsd > 0 && person.paidNgn > 0 ? ' + ' : ''}
                                {person.paidNgn > 0 ? formatNgn(person.paidNgn) : ''}
                              </span>
                            )}
                            {!confirming && (
                              <button
                                type="button"
                                aria-label="Delete person"
                                onClick={() => setConfirmDeleteKey(person.key)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#636366] hover:bg-red-950/40 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {confirming && (
                          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-950/30 px-3 py-2 text-[12px]">
                            <span className="text-red-200">Delete this person?</span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={() => setConfirmDeleteKey(null)}
                                className="min-h-[32px] rounded-lg bg-white/[0.08] px-2.5 py-1 font-medium text-[#E4E4E7]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={() => void handleDeletePerson(person.key)}
                                className="min-h-[32px] rounded-lg bg-[#EF4444] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                              >
                                {deleting ? 'Deleting...' : 'Delete'}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MONEY */}
          {activeTab === 'money' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#101013] p-1">
                {(['payments', 'referrals', 'credits'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setMoneySubTab(sub)}
                    className={`h-9 rounded-lg text-[13px] font-semibold capitalize transition-colors ${
                      moneySubTab === sub ? 'bg-white text-black' : 'text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              {moneyLoading ? (
                <div className="flex items-center justify-center py-12 text-[#8E8E93]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : moneySubTab === 'payments' ? (
                <div className="space-y-3">
                  <div className="flex gap-1.5 overflow-x-auto">
                    {PAYMENT_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPaymentFilter(f.id)}
                        className={`shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium ${
                          paymentFilter === f.id
                            ? 'border-white bg-white text-black'
                            : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {payments.length === 0 ? (
                    <p className="rounded-2xl border border-white/[0.08] bg-[#101013] p-6 text-center text-[13px] text-[#71717A]">
                      No payments yet.
                    </p>
                  ) : (
                    payments.map((p) => (
                      <div key={p.id} className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-semibold text-white">{p.email}</p>
                            <p className="mt-0.5 text-[12px] text-[#8E8E93]">
                              {p.plan === 'step2_full_training' ? 'Full Training' : 'Single Trial'} · {p.provider}
                            </p>
                            <p className="mt-1 truncate font-mono text-[11px] text-[#636366]">{p.reference}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-[14px] font-bold text-white">
                              {formatMinor(p.amount, p.currency)}
                            </p>
                            <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium capitalize ${
                              badgeClasses(['paid', 'success', 'completed'].includes(p.status.toLowerCase()) ? 'emerald' : p.status.toLowerCase() === 'pending' ? 'amber' : 'red')
                            }`}>
                              {p.status}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : moneySubTab === 'referrals' ? (
                <div className="space-y-3">
                  <div className="flex gap-1.5">
                    {REFERRAL_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setReferralFilter(f.id)}
                        className={`rounded-full border px-3 py-1 text-[12px] font-medium ${
                          referralFilter === f.id
                            ? 'border-white bg-white text-black'
                            : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {referrals.length === 0 ? (
                    <p className="rounded-2xl border border-white/[0.08] bg-[#101013] p-6 text-center text-[13px] text-[#71717A]">
                      No referrals recorded yet.
                    </p>
                  ) : (
                    referrals.map((r) => (
                      <div key={r.id} className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-semibold text-white">
                              {r.referrer_email || r.referrer_code || 'Referrer'}
                            </p>
                            <p className="mt-0.5 truncate text-[12px] text-[#8E8E93]">
                              Referred {r.referred_email}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[14px] font-bold text-white">
                            {formatMinor(r.commission_amount, r.currency)}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${badgeClasses(r.status === 'paid' ? 'emerald' : 'amber')}`}>
                            {r.status}
                          </span>
                          <button
                            type="button"
                            disabled={busyReferralId === r.id}
                            onClick={() => void handleReferralStatus(r.id, r.status === 'paid' ? 'pending' : 'paid')}
                            className="min-h-[36px] rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-1 text-[12px] font-medium text-white hover:border-white/25 disabled:opacity-40"
                          >
                            {busyReferralId === r.id
                              ? 'Saving...'
                              : r.status === 'paid'
                                ? 'Mark Pending'
                                : 'Mark Paid'}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#71717A]" />
                    <input
                      type="search"
                      value={userQuery}
                      onChange={(e) => setUserQuery(e.target.value)}
                      placeholder="Search user email or referral code..."
                      className="h-10 w-full rounded-xl border border-white/[0.1] bg-[#101013] pr-8 pl-9 text-[13px] text-white placeholder:text-[#636366] focus:border-white/25 focus:outline-none"
                    />
                    {userQuery && (
                      <button
                        type="button"
                        onClick={() => setUserQuery('')}
                        aria-label="Clear search"
                        className="absolute inset-y-0 right-1 flex w-8 items-center justify-center text-[#71717A] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {users.length === 0 ? (
                    <p className="rounded-2xl border border-white/[0.08] bg-[#101013] p-6 text-center text-[13px] text-[#71717A]">
                      No accounts found.
                    </p>
                  ) : (
                    users.map((u) => (
                      <div key={u.id} className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-semibold text-white">{u.email}</p>
                            <p className="mt-0.5 text-[12px] text-[#8E8E93]">
                              {u.tier.replaceAll('_', ' ')} · Code {u.referral_code}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[13px] font-bold text-[#34D399]">
                            {u.credits_remaining} left
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleAdjustCredits(u.id, { delta: 1 })}
                            className="min-h-[36px] rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[12px] text-[#E4E4E7] disabled:opacity-40"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleAdjustCredits(u.id, { delta: 3 })}
                            className="min-h-[36px] rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[12px] text-[#E4E4E7] disabled:opacity-40"
                          >
                            +3
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleAdjustCredits(u.id, { delta: 8, tier: 'full_training' })}
                            className="min-h-[36px] rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[12px] text-[#E4E4E7] disabled:opacity-40"
                          >
                            +8 Full
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleAdjustCredits(u.id, { credits: 0 })}
                            className="min-h-[36px] rounded-lg border border-red-500/25 bg-red-950/25 px-3 py-1 text-[12px] text-red-300 disabled:opacity-40"
                          >
                            Set 0
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-4">
              {/* Card 1: AI Model Tier */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#F59E0B]" />
                  <h2 className="text-[14px] font-bold text-white">AI Model Tier</h2>
                </div>
                <p className="mt-1 text-[12.5px] text-[#8E8E93]">
                  Keep on Free while testing; flip to Paid when live revenue covers inference.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(['free', 'paid'] as const).map((tier) => {
                    const active = (settings?.ai_model_tier ?? 'free') === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        disabled={savingTier}
                        onClick={() => void handleTierToggle(tier)}
                        className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                          active
                            ? 'border-white bg-white text-black'
                            : 'border-white/[0.08] bg-[#08080A] text-[#A1A1AA] hover:border-white/20'
                        }`}
                      >
                        <p className="text-[13.5px] font-bold capitalize">{tier} models</p>
                        <p className={`mt-0.5 text-[11.5px] ${active ? 'text-black/70' : 'text-[#71717A]'}`}>
                          {tier === 'free' ? 'OpenRouter free pool' : 'Premium fast models'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Card 2: System Health & Live Version */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <h2 className="text-[14px] font-bold text-white">System Status</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(() => {
                    const activeGateway = publicHealth?.activeGateway ?? overview?.health.activeGateway ?? 'sandbox';
                    const hasPaystack = Boolean(publicHealth?.hasPaystack ?? overview?.health.hasPaystack);
                    const hasKorapay = Boolean(publicHealth?.hasKorapay ?? overview?.health.hasKorapay);
                    return [
                      { label: 'Deepgram', status: (publicHealth?.hasDeepgram ?? overview?.health.hasDeepgram) ? 'Connected' : 'Missing', tone: (publicHealth?.hasDeepgram ?? overview?.health.hasDeepgram) ? 'ok' : 'bad' },
                      { label: 'OpenRouter', status: (publicHealth?.hasOpenRouter ?? overview?.health.hasOpenRouter) ? 'Connected' : 'Missing', tone: (publicHealth?.hasOpenRouter ?? overview?.health.hasOpenRouter) ? 'ok' : 'bad' },
                      { label: 'Paystack', status: hasPaystack ? 'Connected' : 'Needs key', tone: hasPaystack ? 'ok' : 'warn' },
                      { label: 'KoraPay', status: activeGateway === 'korapay' && hasKorapay ? 'Active' : hasKorapay ? 'Off (standby)' : 'Off', tone: activeGateway === 'korapay' && hasKorapay ? 'ok' : 'muted' },
                      { label: 'Workers AI', status: (publicHealth?.hasAI ?? overview?.health.hasAI) ? 'Connected' : 'Missing', tone: (publicHealth?.hasAI ?? overview?.health.hasAI) ? 'ok' : 'bad' },
                      { label: 'Gateway', status: activeGateway, tone: activeGateway === 'sandbox' ? 'warn' : 'plain' },
                      { label: 'Checkout', status: String(publicHealth?.paymentMode ?? overview?.health.paymentMode ?? 'unknown'), tone: 'plain' },
                      { label: 'Build', status: String(versionInfo?.buildId ?? 'dev'), tone: 'plain' },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border border-white/[0.06] bg-[#08080A] px-3 py-2.5">
                        <p className="text-[11px] text-[#71717A]">{item.label}</p>
                        <p
                          className={`mt-0.5 truncate text-[12px] font-semibold ${
                            item.tone === 'ok'
                              ? 'text-[#34D399]'
                              : item.tone === 'warn'
                                ? 'text-[#FBBF24]'
                                : item.tone === 'bad'
                                  ? 'text-[#F87171]'
                                  : item.tone === 'muted'
                                    ? 'text-[#71717A]'
                                    : 'font-mono capitalize text-white'
                          }`}
                        >
                          {item.status}
                        </p>
                      </div>
                    ));
                  })()}
                </div>
              </section>

              {/* Card 3: CSV Exports */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <h2 className="text-[14px] font-bold text-white">Export Data</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {EXPORTS.map((exp) => (
                    <button
                      key={exp.id}
                      type="button"
                      disabled={exportingType === exp.id}
                      onClick={() => void handleExport(exp.id)}
                      className="flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#08080A] px-3 py-2.5 text-left transition-colors hover:border-white/20 disabled:opacity-50"
                    >
                      <div className="flex w-full items-center justify-between text-[13px] font-semibold text-white">
                        <span>{exp.label}</span>
                        <Download className="h-3.5 w-3.5 text-[#8E8E93]" />
                      </div>
                      <span className="mt-0.5 text-[11px] text-[#71717A]">{exp.hint}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Card 4: Danger Zone — Reset Test Data */}
              <section className="rounded-2xl border border-red-500/30 bg-red-950/20 p-4">
                <h2 className="text-[14px] font-bold text-red-200">Reset Test Data</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-red-200/80">
                  Wipes all visitors, activity logs, trials, leads, payments, referrals, and user accounts. Preserves your settings, admin password, and audio assets.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="Type DELETE to confirm"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-red-500/30 bg-[#08080A] px-3 font-mono text-[13px] text-white placeholder:text-[#71717A] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={resetConfirmText !== 'DELETE' || resetBusy}
                    onClick={() => void handleResetTestData()}
                    className="h-10 shrink-0 rounded-xl bg-[#EF4444] px-4 text-[13px] font-semibold text-white transition-opacity disabled:opacity-40"
                  >
                    {resetBusy ? 'Wiping...' : 'Wipe All Data'}
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>

        {/* Mobile Safe-Area 4-Tab Bottom Bar */}
        <nav
          aria-label="Admin navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0A0A0D]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <div className="grid grid-cols-4 gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
                    active ? 'text-white' : 'text-[#71717A]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Person Inspector Sheet / Right Drawer */}
      {inspectorKey && (
        <AdminPersonInspector
          key={`${inspectorKey}-${inspectorDetail?.person.tag ?? 'loading'}-${inspectorDetail?.person.adminNote ?? ''}`}
          detail={inspectorDetail}
          loading={inspectorLoading}
          onClose={() => {
            setInspectorKey(null);
            setInspectorDetail(null);
          }}
          onSaveMeta={handleSaveMeta}
          onDelete={handleDeletePerson}
          onAdjustCredits={handleAdjustCredits}
        />
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-[4.25rem] z-50 flex justify-center px-4 lg:top-auto lg:bottom-5">
          <div
            className={`rounded-xl border px-3.5 py-2 text-[12.5px] font-medium shadow-xl backdrop-blur-md ${
              toast.tone === 'error'
                ? 'border-red-500/40 bg-red-950/90 text-red-100'
                : toast.tone === 'success'
                  ? 'border-[#10B981]/35 bg-[#0A1F18]/95 text-[#6EE7B7]'
                  : 'border-white/[0.12] bg-[#16161B]/95 text-[#E4E4E7]'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
