import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  adminLogin,
  clearSavedAdminPassword,
  downloadAdminCsv,
  fetchAdminLeads,
  fetchAdminOverview,
  fetchAdminPayments,
  fetchAdminReferrals,
  fetchAdminSessions,
  fetchAdminSettings,
  fetchAdminUsers,
  fetchPublicHealth,
  fetchVersionInfo,
  getRememberPreference,
  getSavedAdminPassword,
  saveAdminPassword,
  saveRememberPreference,
  updateAdminReferralStatus,
  updateAdminSettings,
  updateAdminUserCredits,
  type AdminExportType,
  type AdminLead,
  type AdminOverviewResponse,
  type AdminPayment,
  type AdminPaymentStatusFilter,
  type AdminReferral,
  type AdminReferralStatusFilter,
  type AdminSession,
  type AdminSessionFilter,
  type AdminSettingsResponse,
  type AdminUser,
  type AiModelTier,
  type PublicHealthResponse,
  type VersionInfoResponse,
} from '../lib/adminApi';
import { VisaTrialLogo } from './VisaTrialLogo';

interface AdminConsoleProps {
  onExitToSite?: () => void;
}

type AdminTab = 'overview' | 'trials' | 'money' | 'growth' | 'system';
type MoneySubTab = 'users' | 'payments';
type GrowthSubTab = 'leads' | 'referrals';

interface ToastMessage {
  id: number;
  tone: 'success' | 'error' | 'info';
  text: string;
}

const NAV_ITEMS: ReadonlyArray<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'trials', label: 'Trials', icon: MessageSquare },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'growth', label: 'Growth', icon: Users },
  { id: 'system', label: 'System', icon: Settings },
];

const SESSION_FILTERS: ReadonlyArray<{ id: AdminSessionFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'free', label: 'Free' },
  { id: 'completed', label: 'Completed' },
  { id: 'active', label: 'Active' },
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

const EXPORT_ITEMS: ReadonlyArray<{ id: AdminExportType; label: string; hint: string }> = [
  { id: 'users', label: 'Users CSV', hint: 'Accounts, tiers, credits, referrals' },
  { id: 'payments', label: 'Payments CSV', hint: 'References, amounts, status' },
  { id: 'leads', label: 'Leads CSV', hint: 'Captured emails and risk flags' },
  { id: 'referrals', label: 'Referrals CSV', hint: 'Commissions and payout status' },
  { id: 'sessions', label: 'Sessions CSV', hint: 'Interviews, modes, scores' },
];

function formatNgn(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

function formatMinorMoney(amountMinor: number, currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  const major = (Number.isFinite(amountMinor) ? amountMinor : 0) / 100;
  if (code === 'NGN') return formatNgn(major);
  if (code === 'USD') return formatUsd(major);
  return `${major.toFixed(2)} ${code}`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatVisaLabel(intake: Record<string, unknown> | null | undefined): string {
  const raw = typeof intake?.visaType === 'string' ? intake.visaType.toLowerCase() : '';
  if (raw === 'f1') return 'F-1';
  if (raw === 'b1b2') return 'B-1/B-2';
  if (raw === 'j1') return 'J-1';
  return 'Visa';
}

function formatOfficerMode(mode: string): string {
  if (mode === 'hostile_trap') return 'Hostile Trap';
  if (mode === 'strict') return 'Strict';
  if (mode === 'standard') return 'Standard';
  return mode.replaceAll('_', ' ');
}

function formatPlanLabel(plan: string): string {
  if (plan === 'step2_full_training') return 'Full Training';
  if (plan === 'step1_continue') return 'Step 1 Follow-Up';
  return plan.replaceAll('_', ' ');
}

function formatTierLabel(tier: string): string {
  if (tier === 'full_training') return 'Full Training';
  if (tier === 'step1') return 'Step 1';
  if (tier === 'free') return 'Free';
  return tier.replaceAll('_', ' ');
}

function formatAppointmentLabel(value: string | null | undefined): string {
  if (!value) return 'Not set';
  if (value === 'within_7_days') return 'Within 7 days';
  if (value === 'this_month') return 'This month';
  if (value === '1_to_3_months') return '1 to 3 months';
  if (value === 'just_planning') return 'Just planning';
  return value.replaceAll('_', ' ');
}

function humanizeKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replaceAll('_', ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

function statusTone(status: string): 'emerald' | 'amber' | 'red' | 'zinc' {
  const s = status.toLowerCase();
  if (s === 'paid' || s === 'success' || s === 'completed' || s === 'approved_ready') {
    return 'emerald';
  }
  if (s === 'pending' || s === 'pending_payment' || s === 'active' || s === 'borderline_high_risk') {
    return 'amber';
  }
  if (s === 'failed' || s === 'refused_214b' || s === 'cancelled') {
    return 'red';
  }
  return 'zinc';
}

function badgeClasses(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') {
    return 'border-[#10B981]/25 bg-[#10B981]/10 text-[#34D399]';
  }
  if (tone === 'amber') {
    return 'border-[#F59E0B]/25 bg-[#F59E0B]/10 text-[#FBBF24]';
  }
  if (tone === 'red') {
    return 'border-[#EF4444]/25 bg-[#EF4444]/10 text-[#F87171]';
  }
  return 'border-white/[0.08] bg-white/[0.04] text-[#A1A1AA]';
}

function dotClasses(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') return 'bg-[#10B981]';
  if (tone === 'amber') return 'bg-[#F59E0B]';
  if (tone === 'red') return 'bg-[#EF4444]';
  return 'bg-[#71717A]';
}

function isPaidSession(session: AdminSession): boolean {
  return session.stage !== 'free_q1_q3';
}

function errorMessageOf(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

function getInitialAuthState(): 'checking' | 'locked' {
  return getSavedAdminPassword().length > 0 ? 'checking' : 'locked';
}

export function AdminConsole({ onExitToSite }: AdminConsoleProps) {
  const [authState, setAuthState] = useState<'checking' | 'locked' | 'unlocked'>(getInitialAuthState);
  const [adminPassword, setAdminPassword] = useState<string>(() => getSavedAdminPassword());
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState<boolean>(() => getRememberPreference());
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [moneySubTab, setMoneySubTab] = useState<MoneySubTab>('users');
  const [growthSubTab, setGrowthSubTab] = useState<GrowthSubTab>('leads');

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [settings, setSettings] = useState<AdminSettingsResponse | null>(null);
  const [savingTier, setSavingTier] = useState(false);

  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [sessionFilter, setSessionFilter] = useState<AdminSessionFilter>('all');
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<AdminSession | null>(null);

  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [usersTotal, setUsersTotal] = useState(0);
  const [userSearch, setUserSearch] = useState('');
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [customCreditUserId, setCustomCreditUserId] = useState<string | null>(null);
  const [customCreditValue, setCustomCreditValue] = useState('');

  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentFilter, setPaymentFilter] = useState<AdminPaymentStatusFilter>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);

  const [leads, setLeads] = useState<AdminLead[] | null>(null);
  const [leadsTotal, setLeadsTotal] = useState(0);
  const [leadSearch, setLeadSearch] = useState('');
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);

  const [referrals, setReferrals] = useState<AdminReferral[] | null>(null);
  const [referralsTotal, setReferralsTotal] = useState(0);
  const [referralFilter, setReferralFilter] = useState<AdminReferralStatusFilter>('all');
  const [referralsLoading, setReferralsLoading] = useState(false);
  const [referralsError, setReferralsError] = useState<string | null>(null);
  const [busyReferralId, setBusyReferralId] = useState<string | null>(null);

  const [exportingType, setExportingType] = useState<AdminExportType | null>(null);
  const [publicHealth, setPublicHealth] = useState<PublicHealthResponse | null>(null);
  const [versionInfo, setVersionInfo] = useState<VersionInfoResponse | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    toastSeqRef.current += 1;
    const id = toastSeqRef.current;
    setToast({ id, tone, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleUnauthorized = useCallback((message?: string) => {
    clearSavedAdminPassword();
    setAdminPassword('');
    setOverview(null);
    setSettings(null);
    setSessions(null);
    setUsers(null);
    setPayments(null);
    setLeads(null);
    setReferrals(null);
    setSelectedSession(null);
    setLoginError(message ?? 'Saved password was rejected. Enter it again.');
    setAuthState('locked');
  }, []);

  const handleSignOut = useCallback(() => {
    clearSavedAdminPassword();
    setAdminPassword('');
    setPasswordInput('');
    setOverview(null);
    setSettings(null);
    setSessions(null);
    setUsers(null);
    setPayments(null);
    setLeads(null);
    setReferrals(null);
    setSelectedSession(null);
    setLoginError(null);
    setAuthState('locked');
    showToast('Signed out and cleared saved password.', 'info');
  }, [showToast]);

  const currentAiTier: AiModelTier =
    settings?.ai_model_tier ?? overview?.health.aiModelTier ?? 'free';

  const loadOverview = useCallback(
    async (pwd: string) => {
      setOverviewLoading(true);
      setOverviewError(null);
      try {
        const data = await fetchAdminOverview(pwd);
        setOverview(data);
        setSettings((prev) => prev ?? { ai_model_tier: data.health.aiModelTier, updated_at: null });
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setOverviewError(errorMessageOf(err, 'Could not load overview metrics.'));
      } finally {
        setOverviewLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadSessions = useCallback(
    async (pwd: string, filter: AdminSessionFilter, q: string) => {
      setSessionsLoading(true);
      setSessionsError(null);
      try {
        const data = await fetchAdminSessions(pwd, { filter, q, limit: 50, offset: 0 });
        setSessions(data.sessions);
        setSessionsTotal(data.total);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setSessionsError(errorMessageOf(err, 'Could not load interviews.'));
      } finally {
        setSessionsLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadUsers = useCallback(
    async (pwd: string, q: string) => {
      setUsersLoading(true);
      setUsersError(null);
      try {
        const data = await fetchAdminUsers(pwd, { q, limit: 50, offset: 0 });
        setUsers(data.users);
        setUsersTotal(data.total);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setUsersError(errorMessageOf(err, 'Could not load users.'));
      } finally {
        setUsersLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadPayments = useCallback(
    async (pwd: string, status: AdminPaymentStatusFilter, q: string) => {
      setPaymentsLoading(true);
      setPaymentsError(null);
      try {
        const data = await fetchAdminPayments(pwd, { status, q, limit: 50, offset: 0 });
        setPayments(data.payments);
        setPaymentsTotal(data.total);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setPaymentsError(errorMessageOf(err, 'Could not load payments.'));
      } finally {
        setPaymentsLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadLeads = useCallback(
    async (pwd: string, q: string) => {
      setLeadsLoading(true);
      setLeadsError(null);
      try {
        const data = await fetchAdminLeads(pwd, { q, limit: 100, offset: 0 });
        setLeads(data.leads);
        setLeadsTotal(data.total);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setLeadsError(errorMessageOf(err, 'Could not load leads.'));
      } finally {
        setLeadsLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadReferrals = useCallback(
    async (pwd: string, status: AdminReferralStatusFilter) => {
      setReferralsLoading(true);
      setReferralsError(null);
      try {
        const data = await fetchAdminReferrals(pwd, { status, limit: 50, offset: 0 });
        setReferrals(data.referrals);
        setReferralsTotal(data.total);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setReferralsError(errorMessageOf(err, 'Could not load referrals.'));
      } finally {
        setReferralsLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const loadSystem = useCallback(
    async (pwd: string) => {
      setSystemLoading(true);
      setSystemError(null);
      try {
        const [settingsData, healthData, versionData] = await Promise.all([
          fetchAdminSettings(pwd),
          fetchPublicHealth().catch(() => null),
          fetchVersionInfo().catch(() => null),
        ]);
        setSettings(settingsData);
        if (healthData) setPublicHealth(healthData);
        if (versionData) setVersionInfo(versionData);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        setSystemError(errorMessageOf(err, 'Could not load system status.'));
      } finally {
        setSystemLoading(false);
      }
    },
    [handleUnauthorized],
  );

  // Auto-authenticate on mount if a password is saved in localStorage
  useEffect(() => {
    const saved = getSavedAdminPassword();
    if (!saved) return;

    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchAdminOverview(saved);
        if (cancelled) return;
        setOverview(data);
        setSettings({ ai_model_tier: data.health.aiModelTier, updated_at: null });
        setAdminPassword(saved);
        setAuthState('unlocked');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof AdminApiError && err.status === 401) {
          handleUnauthorized('Saved password was rejected. Enter it again.');
        } else {
          setLoginError(errorMessageOf(err, 'Could not reach admin API. Check connection and try again.'));
          setAuthState('locked');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handleUnauthorized]);

  // Lazy-fetch tab data when unlocked and switching tabs/filters (debounced for search)
  useEffect(() => {
    if (authState !== 'unlocked' || !adminPassword) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      if (activeTab === 'trials') {
        void loadSessions(adminPassword, sessionFilter, sessionSearch);
      } else if (activeTab === 'money' && moneySubTab === 'users') {
        void loadUsers(adminPassword, userSearch);
      } else if (activeTab === 'money' && moneySubTab === 'payments') {
        void loadPayments(adminPassword, paymentFilter, paymentSearch);
      } else if (activeTab === 'growth' && growthSubTab === 'leads') {
        void loadLeads(adminPassword, leadSearch);
      } else if (activeTab === 'growth' && growthSubTab === 'referrals') {
        void loadReferrals(adminPassword, referralFilter);
      } else if (activeTab === 'system') {
        void loadSystem(adminPassword);
      }
    }, activeTab === 'trials' || activeTab === 'money' || activeTab === 'growth' ? 180 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    authState,
    adminPassword,
    activeTab,
    moneySubTab,
    growthSubTab,
    sessionFilter,
    sessionSearch,
    userSearch,
    paymentFilter,
    paymentSearch,
    leadSearch,
    referralFilter,
    loadSessions,
    loadUsers,
    loadPayments,
    loadLeads,
    loadReferrals,
    loadSystem,
  ]);

  const handleLoginSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = passwordInput.trim();
    if (!candidate) {
      setLoginError('Enter your admin password.');
      return;
    }

    setLoginBusy(true);
    setLoginError(null);
    try {
      await adminLogin(candidate);
      saveRememberPreference(rememberDevice);
      if (rememberDevice) {
        saveAdminPassword(candidate);
      } else {
        clearSavedAdminPassword();
      }
      setAdminPassword(candidate);
      setPasswordInput('');
      const data = await fetchAdminOverview(candidate);
      setOverview(data);
      setSettings({ ai_model_tier: data.health.aiModelTier, updated_at: null });
      setAuthState('unlocked');
      showToast('Admin console unlocked.');
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 503) {
        setLoginError('Admin secret is not configured on the server.');
      } else if (err instanceof AdminApiError && err.status === 401) {
        setLoginError('Incorrect admin password.');
      } else {
        setLoginError(errorMessageOf(err, 'Unlock failed. Try again.'));
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRefreshActive = async () => {
    if (!adminPassword || refreshing) return;
    setRefreshing(true);
    try {
      if (activeTab === 'overview') {
        await loadOverview(adminPassword);
      } else if (activeTab === 'trials') {
        await loadSessions(adminPassword, sessionFilter, sessionSearch);
      } else if (activeTab === 'money' && moneySubTab === 'users') {
        await loadUsers(adminPassword, userSearch);
      } else if (activeTab === 'money' && moneySubTab === 'payments') {
        await loadPayments(adminPassword, paymentFilter, paymentSearch);
      } else if (activeTab === 'growth' && growthSubTab === 'leads') {
        await loadLeads(adminPassword, leadSearch);
      } else if (activeTab === 'growth' && growthSubTab === 'referrals') {
        await loadReferrals(adminPassword, referralFilter);
      } else if (activeTab === 'system') {
        await Promise.all([loadSystem(adminPassword), loadOverview(adminPassword)]);
      }
      showToast('Data refreshed.', 'info');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSwitchAiTier = async (nextTier: AiModelTier) => {
    if (!adminPassword || savingTier || nextTier === currentAiTier) return;
    setSavingTier(true);
    try {
      const updated = await updateAdminSettings(adminPassword, nextTier);
      setSettings({ ai_model_tier: updated.ai_model_tier, updated_at: updated.updated_at });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              health: {
                ...prev.health,
                aiModelTier: updated.ai_model_tier,
              },
            }
          : prev,
      );
      showToast(
        updated.ai_model_tier === 'paid'
          ? 'Switched to Paid OpenRouter models.'
          : 'Switched to Free OpenRouter rotation.',
      );
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast(errorMessageOf(err, 'Failed to update AI model tier.'), 'error');
    } finally {
      setSavingTier(false);
    }
  };

  const handleAdjustCredits = async (user: AdminUser, delta: number) => {
    if (!adminPassword || busyUserId) return;
    setBusyUserId(user.id);
    try {
      const res = await updateAdminUserCredits(adminPassword, user.id, { delta });
      setUsers((prev) => (prev ? prev.map((u) => (u.id === user.id ? res.user : u)) : prev));
      const sign = delta >= 0 ? `+${delta}` : String(delta);
      showToast(`${sign} credits for ${user.email} (${res.user.credits_remaining} left).`);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast(errorMessageOf(err, 'Could not update credits.'), 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSetCustomCredits = async (user: AdminUser) => {
    if (!adminPassword || busyUserId) return;
    const parsed = Number.parseInt(customCreditValue.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      showToast('Enter a whole number of 0 or more.', 'error');
      return;
    }
    setBusyUserId(user.id);
    try {
      const res = await updateAdminUserCredits(adminPassword, user.id, { credits: parsed });
      setUsers((prev) => (prev ? prev.map((u) => (u.id === user.id ? res.user : u)) : prev));
      setCustomCreditUserId(null);
      setCustomCreditValue('');
      showToast(`Set ${user.email} to ${res.user.credits_remaining} credits.`);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast(errorMessageOf(err, 'Could not save credits.'), 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleReferralStatus = async (referral: AdminReferral) => {
    if (!adminPassword || busyReferralId) return;
    const nextStatus: 'pending' | 'paid' = referral.status === 'paid' ? 'pending' : 'paid';
    setBusyReferralId(referral.id);
    try {
      const res = await updateAdminReferralStatus(adminPassword, referral.id, nextStatus);
      setReferrals((prev) =>
        prev ? prev.map((r) => (r.id === referral.id ? { ...r, ...res.referral, status: nextStatus } : r)) : prev,
      );
      setOverview((prev) => {
        if (!prev) return prev;
        const deltaPaid = nextStatus === 'paid' ? 1 : -1;
        return {
          ...prev,
          stats: {
            ...prev.stats,
            paidReferrals: Math.max(0, prev.stats.paidReferrals + deltaPaid),
            pendingReferrals: Math.max(0, prev.stats.pendingReferrals - deltaPaid),
          },
        };
      });
      showToast(`Marked referral as ${nextStatus}.`);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast(errorMessageOf(err, 'Could not update referral status.'), 'error');
    } finally {
      setBusyReferralId(null);
    }
  };

  const handleCopyEmail = async (lead: AdminLead) => {
    try {
      await navigator.clipboard.writeText(lead.email);
      setCopiedLeadId(lead.id);
      showToast(`Copied ${lead.email}.`);
      window.setTimeout(() => {
        setCopiedLeadId((prev) => (prev === lead.id ? null : prev));
      }, 1800);
    } catch {
      showToast('Clipboard blocked by browser.', 'error');
    }
  };

  const handleExportCsv = async (type: AdminExportType) => {
    if (!adminPassword || exportingType) return;
    setExportingType(type);
    try {
      const filename = await downloadAdminCsv(adminPassword, type);
      showToast(`Downloaded ${filename}.`);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast(errorMessageOf(err, `Failed to export ${type} CSV.`), 'error');
    } finally {
      setExportingType(null);
    }
  };

  const handleRememberToggle = () => {
    const next = !rememberDevice;
    setRememberDevice(next);
    saveRememberPreference(next);
  };

  // Close trial detail sheet on Escape
  useEffect(() => {
    if (!selectedSession) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedSession(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSession]);

  if (authState === 'checking') {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 text-[#F5F5F7]">
        <div className="flex flex-col items-center gap-4">
          <VisaTrialLogo size={36} />
          <div className="flex items-center gap-2.5 text-[14px] font-medium text-[#A1A1AA]">
            <Loader2 className="h-4 w-4 animate-spin text-white" />
            <span>Unlocking admin...</span>
          </div>
        </div>
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 py-10 text-[#F5F5F7]">
        <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative z-10 w-full max-w-sm">
          <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.05)] sm:p-7">
            <div className="flex flex-col items-center text-center">
              <VisaTrialLogo size={32} />
              <h1 className="mt-3.5 text-[20px] font-bold tracking-[-0.02em] text-white">
                VisaTrial Admin
              </h1>
              <p className="mt-1 text-[13px] text-[#8E8E93]">
                Owner console for revenue, trials, and AI routing.
              </p>
            </div>

            {loginError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2.5 text-[13px] text-[#FCA5A5]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="admin-password-input"
                  className="mb-1.5 block text-[12px] font-medium text-[#A1A1AA]"
                >
                  Admin password
                </label>
                <div className="relative">
                  <input
                    id="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoFocus
                    value={passwordInput}
                    onChange={(event) => setPasswordInput(event.target.value)}
                    placeholder="Enter password"
                    className="h-12 w-full rounded-xl border border-white/[0.08] bg-[#16161A] pr-11 pl-3.5 text-[15px] text-white placeholder-[#71717A] transition-colors outline-none focus:border-white/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#8E8E93] transition-colors hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={rememberDevice}
                onClick={handleRememberToggle}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#16161A]/60 px-3.5 py-2.5 text-left transition-colors hover:border-white/[0.14]"
              >
                <span className="text-[13px] font-medium text-[#D4D4D8]">
                  Remember on this device (auto-login)
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    rememberDevice ? 'bg-[#10B981]' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      rememberDevice ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    }`}
                  />
                </span>
              </button>

              <button
                type="submit"
                disabled={loginBusy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-[14.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
              >
                {loginBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Unlocking...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>Unlock admin</span>
                  </>
                )}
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
      </div>
    );
  }

  const aiTierPillClasses =
    currentAiTier === 'paid'
      ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]'
      : 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FBBF24]';

  const stats = overview?.stats;
  const health = overview?.health;

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-[#F5F5F7] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-white/[0.08] lg:bg-[#09090C]">
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-5 py-4">
          <VisaTrialLogo size={22} />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold tracking-[-0.02em] text-white">
              VisaTrial Admin
            </p>
            <p className="truncate text-[11px] text-[#71717A]">Owner console</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Admin sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-[14px] font-medium transition-colors ${
                  active
                    ? 'bg-white/[0.09] text-white'
                    : 'text-[#8E8E93] hover:bg-white/[0.04] hover:text-[#E4E4E7]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-white/[0.08] p-4">
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#101013] px-3 py-2.5">
            <span className="text-[12px] text-[#8E8E93]">AI Tier</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${aiTierPillClasses}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  currentAiTier === 'paid' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
              />
              {currentAiTier === 'paid' ? 'Paid' : 'Free'}
            </span>
          </div>

          {onExitToSite && (
            <button
              type="button"
              onClick={onExitToSite}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-[13px] font-medium text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-white"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Back to site</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-[13px] font-medium text-[#F87171] transition-colors hover:bg-[#EF4444]/10"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-[100dvh] min-w-0 flex-1 flex-col lg:pl-60">
        {/* Mobile Sticky Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.08] bg-[#050507]/95 px-4 py-3 backdrop-blur-md lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <VisaTrialLogo size={20} />
            <span className="truncate text-[14px] font-bold tracking-[-0.02em] text-white">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('system')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold ${aiTierPillClasses}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  currentAiTier === 'paid' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
              />
              {currentAiTier === 'paid' ? 'Paid AI' : 'Free AI'}
            </button>

            <button
              type="button"
              onClick={handleRefreshActive}
              disabled={refreshing}
              aria-label="Refresh data"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#101013] text-[#D4D4D8] transition-colors hover:border-white/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Desktop Header */}
        <div className="hidden lg:flex lg:items-center lg:justify-between lg:border-b lg:border-white/[0.08] lg:px-8 lg:py-4">
          <div>
            <h1 className="text-[20px] font-bold tracking-[-0.02em] text-white">
              {NAV_ITEMS.find((item) => item.id === activeTab)?.label}
            </h1>
            <p className="text-[12.5px] text-[#8E8E93]">
              Live VisaTrial operations and revenue console
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {health?.timestamp && (
              <span className="font-mono text-[11.5px] text-[#71717A]">
                Updated {formatDateTime(health.timestamp)}
              </span>
            )}
            <button
              type="button"
              onClick={handleRefreshActive}
              disabled={refreshing}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#101013] px-3.5 text-[13px] font-medium text-[#E4E4E7] transition-colors hover:border-white/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 lg:px-8 lg:py-6">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4 lg:space-y-6">
              {overviewError && (
                <ErrorBanner
                  message={overviewError}
                  onRetry={() => void loadOverview(adminPassword)}
                />
              )}

              {overviewLoading && !overview ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                    {[0, 1, 2, 3].map((idx) => (
                      <SkeletonCard key={idx} className="h-28" />
                    ))}
                  </div>
                  <SkeletonCard className="h-32" />
                  <SkeletonCard className="h-44" />
                </div>
              ) : (
                <>
                  {/* KPI Grid: 2x2 mobile / 4-col desktop */}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                      <p className="text-[11.5px] font-medium text-[#8E8E93]">Revenue</p>
                      <p className="mt-1.5 truncate font-mono text-[19px] font-bold tracking-[-0.02em] text-white sm:text-[22px]">
                        {formatNgn(stats?.revenueNgn ?? 0)}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] text-[#A1A1AA]">
                        {formatUsd(stats?.revenueUsd ?? 0)} · {stats?.paymentsCount ?? 0} paid
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                      <p className="text-[11.5px] font-medium text-[#8E8E93]">Paid Users</p>
                      <p className="mt-1.5 font-mono text-[22px] font-bold tracking-[-0.02em] text-white">
                        {stats?.paidUsers ?? 0}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#34D399]">
                        <span className="font-mono font-semibold">
                          {(stats?.conversionRatePct ?? 0).toFixed(1)}%
                        </span>{' '}
                        conv. of <span className="font-mono">{stats?.totalUsers ?? 0}</span>
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                      <p className="text-[11.5px] font-medium text-[#8E8E93]">Interviews</p>
                      <p className="mt-1.5 font-mono text-[22px] font-bold tracking-[-0.02em] text-white">
                        {stats?.totalSessions ?? 0}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
                        <span className="font-mono">{stats?.freeSessions ?? 0}</span> free ·{' '}
                        <span className="font-mono">{stats?.paidSessions ?? 0}</span> paid
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                      <p className="text-[11.5px] font-medium text-[#8E8E93]">Leads & Referrals</p>
                      <p className="mt-1.5 font-mono text-[22px] font-bold tracking-[-0.02em] text-white">
                        {stats?.totalLeads ?? 0}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#FBBF24]">
                        <span className="font-mono font-semibold">
                          {stats?.pendingReferrals ?? 0}
                        </span>{' '}
                        {(stats?.pendingReferrals ?? 0) === 1 ? 'pending payout' : 'pending payouts'}
                      </p>
                    </div>
                  </div>

                  {/* Prominent AI Model Tier Switch */}
                  <AiModelTierCard
                    currentTier={currentAiTier}
                    saving={savingTier}
                    onSelect={(tier) => void handleSwitchAiTier(tier)}
                    updatedAt={settings?.updated_at ?? null}
                  />

                  {/* Service Health Grid */}
                  <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-[14px] font-semibold text-white">Service Health</h2>
                      {health?.timestamp && (
                        <span className="font-mono text-[11px] text-[#71717A] lg:hidden">
                          {formatDateTime(health.timestamp)}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                      <HealthTile label="Deepgram" ok={Boolean(health?.hasDeepgram)} />
                      <HealthTile label="OpenRouter" ok={Boolean(health?.hasOpenRouter)} />
                      <HealthTile label="KoraPay" ok={Boolean(health?.hasKorapay)} />
                      <HealthTile label="Workers AI" ok={Boolean(health?.hasAI)} />
                      <div className="col-span-2 rounded-xl border border-white/[0.07] bg-[#16161A] px-3 py-2.5 sm:col-span-1">
                        <p className="text-[11px] text-[#8E8E93]">Payment Mode</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              health?.paymentMode === 'live' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                            }`}
                          />
                          <span className="text-[12.5px] font-semibold capitalize text-white">
                            {health?.paymentMode ?? 'unknown'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Recent Payments & Recent Trials */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[14px] font-semibold text-white">Recent Payments</h2>
                        <button
                          type="button"
                          onClick={() => {
                            setMoneySubTab('payments');
                            setActiveTab('money');
                          }}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] transition-colors hover:text-white"
                        >
                          <span>View all</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {!overview?.recentPayments?.length ? (
                        <EmptyInline text="No payments yet." />
                      ) : (
                        <div className="space-y-2">
                          {overview.recentPayments.map((payment) => {
                            const tone = statusTone(payment.status);
                            return (
                              <button
                                key={payment.id}
                                type="button"
                                onClick={() => {
                                  setMoneySubTab('payments');
                                  setActiveTab('money');
                                }}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#16161A]/75 px-3.5 py-2.5 text-left transition-colors hover:border-white/[0.14]"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-medium text-white">
                                    {payment.email}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11.5px] text-[#8E8E93]">
                                    {formatPlanLabel(payment.plan)} ·{' '}
                                    <span className="font-mono">{formatShortDate(payment.created_at)}</span>
                                  </p>
                                </div>
                                <div className="shrink-0 text-right">
                                  <p className="font-mono text-[13px] font-semibold text-white">
                                    {formatMinorMoney(payment.amount, payment.currency)}
                                  </p>
                                  <span
                                    className={`mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium capitalize ${badgeClasses(tone)}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(tone)}`} />
                                    {payment.status}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[14px] font-semibold text-white">Recent Trials</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('trials')}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] transition-colors hover:text-white"
                        >
                          <span>View all</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {!overview?.recentSessions?.length ? (
                        <EmptyInline text="No interviews recorded yet." />
                      ) : (
                        <div className="space-y-2">
                          {overview.recentSessions.map((session) => {
                            const tone = statusTone(session.status);
                            return (
                              <button
                                key={session.id}
                                type="button"
                                onClick={() => setSelectedSession(session)}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#16161A]/75 px-3.5 py-2.5 text-left transition-colors hover:border-white/[0.14]"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="rounded-md border border-white/[0.09] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white">
                                      {formatVisaLabel(session.intake as Record<string, unknown> | null)}
                                    </span>
                                    <span className="truncate text-[13px] font-medium text-white">
                                      {session.user_email ?? `Anon ${session.anonymous_session_id.slice(0, 8)}`}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[11.5px] text-[#8E8E93]">
                                    {formatOfficerMode(session.officer_mode)} ·{' '}
                                    <span className="font-mono">{formatDateTime(session.created_at)}</span>
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  {session.readiness_score !== null && (
                                    <span className="font-mono text-[12.5px] font-semibold text-white">
                                      {session.readiness_score}
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex h-2 w-2 rounded-full ${dotClasses(tone)}`}
                                    title={session.status}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: TRIALS (SESSIONS) */}
          {activeTab === 'trials' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                  value={sessionSearch}
                  onChange={setSessionSearch}
                  placeholder="Search email, ID, or risk flag"
                />
                <span className="shrink-0 font-mono text-[12px] text-[#8E8E93]">
                  {sessionsTotal} {sessionsTotal === 1 ? 'trial' : 'trials'}
                </span>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {SESSION_FILTERS.map((filter) => (
                  <FilterPill
                    key={filter.id}
                    active={sessionFilter === filter.id}
                    label={filter.label}
                    onClick={() => setSessionFilter(filter.id)}
                  />
                ))}
              </div>

              {sessionsError && (
                <ErrorBanner
                  message={sessionsError}
                  onRetry={() => void loadSessions(adminPassword, sessionFilter, sessionSearch)}
                />
              )}

              {sessionsLoading && !sessions ? (
                <div className="space-y-2.5">
                  {[0, 1, 2, 3].map((idx) => (
                    <SkeletonCard key={idx} className="h-24" />
                  ))}
                </div>
              ) : !sessions?.length ? (
                <EmptyState title="No trials found" detail="Try clearing your search or changing the filter." />
              ) : (
                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {sessions.map((session) => {
                    const tone = statusTone(session.status);
                    const paid = isPaidSession(session);
                    return (
                      <button
                        key={session.id}
                        type="button"
                        onClick={() => setSelectedSession(session)}
                        className="flex w-full flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#101013] p-4 text-left transition-colors hover:border-white/[0.18] active:scale-[0.99]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                              {formatVisaLabel(session.intake as Record<string, unknown> | null)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badgeClasses(
                                paid ? 'emerald' : 'zinc',
                              )}`}
                            >
                              {paid ? 'Paid' : 'Free'}
                            </span>
                            <span className="rounded-full border border-white/[0.08] bg-[#16161A] px-2 py-0.5 text-[10.5px] text-[#A1A1AA]">
                              {formatOfficerMode(session.officer_mode)}
                            </span>
                          </div>
                          {session.readiness_score !== null ? (
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeClasses(
                                session.readiness_score >= 70
                                  ? 'emerald'
                                  : session.readiness_score >= 45
                                    ? 'amber'
                                    : 'red',
                              )}`}
                            >
                              {session.readiness_score}/100
                            </span>
                          ) : (
                            <span className="shrink-0 font-mono text-[11px] text-[#71717A]">
                              No score
                            </span>
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-white">
                            {session.user_email ?? `Anon ${session.anonymous_session_id.slice(0, 12)}`}
                          </p>
                          {session.risk_flag && (
                            <p className="mt-0.5 truncate text-[12px] text-[#FBBF24]">
                              {session.risk_flag}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11.5px] text-[#8E8E93]">
                          <span className="inline-flex items-center gap-1.5 capitalize">
                            <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(tone)}`} />
                            {session.status.replaceAll('_', ' ')} · T{session.current_turn}
                          </span>
                          <span className="font-mono">{formatDateTime(session.created_at)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MONEY (USERS | PAYMENTS) */}
          {activeTab === 'money' && (
            <div className="space-y-4">
              <div className="inline-flex w-full rounded-xl border border-white/[0.08] bg-[#101013] p-1 sm:w-auto">
                <SubTabButton
                  active={moneySubTab === 'users'}
                  label={`Users${users ? ` (${usersTotal})` : ''}`}
                  onClick={() => setMoneySubTab('users')}
                />
                <SubTabButton
                  active={moneySubTab === 'payments'}
                  label={`Payments${payments ? ` (${paymentsTotal})` : ''}`}
                  onClick={() => setMoneySubTab('payments')}
                />
              </div>

              {moneySubTab === 'users' ? (
                <div className="space-y-4">
                  <SearchInput
                    value={userSearch}
                    onChange={setUserSearch}
                    placeholder="Search user email"
                  />

                  {usersError && (
                    <ErrorBanner
                      message={usersError}
                      onRetry={() => void loadUsers(adminPassword, userSearch)}
                    />
                  )}

                  {usersLoading && !users ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2].map((idx) => (
                        <SkeletonCard key={idx} className="h-32" />
                      ))}
                    </div>
                  ) : !users?.length ? (
                    <EmptyState title="No users found" detail="Users appear here after checkout or sign-in." />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {users.map((user) => {
                        const busy = busyUserId === user.id;
                        const editingCustom = customCreditUserId === user.id;
                        return (
                          <div
                            key={user.id}
                            className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-[14px] font-semibold text-white">
                                  {user.email}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badgeClasses(
                                      user.tier === 'free' ? 'zinc' : 'emerald',
                                    )}`}
                                  >
                                    {formatTierLabel(user.tier)}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#71717A]">
                                    Ref {user.referral_code}
                                  </span>
                                </div>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="font-mono text-[20px] font-bold leading-none text-white">
                                  {user.credits_remaining}
                                </p>
                                <p className="mt-0.5 text-[11px] text-[#8E8E93]">credits</p>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-[#A1A1AA]">
                              <span>
                                <span className="font-mono font-medium text-white">
                                  {user.sessions_count}
                                </span>{' '}
                                {user.sessions_count === 1 ? 'trial' : 'trials'}
                              </span>
                              <span>
                                <span className="font-mono font-medium text-white">
                                  {user.referrals_count}
                                </span>{' '}
                                {user.referrals_count === 1 ? 'referral' : 'referrals'}
                              </span>
                              <span className="ml-auto font-mono text-[11px] text-[#71717A]">
                                {formatShortDate(user.created_at)}
                              </span>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
                              {[-1, 1, 3, 8].map((delta) => (
                                <button
                                  key={delta}
                                  type="button"
                                  disabled={busy || (delta < 0 && user.credits_remaining <= 0)}
                                  onClick={() => void handleAdjustCredits(user, delta)}
                                  className="inline-flex h-10 min-w-[48px] items-center justify-center rounded-xl border border-white/[0.08] bg-[#16161A] px-2.5 font-mono text-[13px] font-semibold text-white transition-colors hover:border-white/25 active:scale-[0.97] disabled:opacity-40"
                                >
                                  {delta > 0 ? `+${delta}` : delta}
                                </button>
                              ))}

                              {!editingCustom ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setCustomCreditUserId(user.id);
                                    setCustomCreditValue(String(user.credits_remaining));
                                  }}
                                  className="ml-auto inline-flex h-10 items-center justify-center rounded-xl border border-white/[0.08] bg-transparent px-3 text-[12.5px] font-medium text-[#D4D4D8] transition-colors hover:border-white/20 hover:text-white disabled:opacity-40"
                                >
                                  Set exact
                                </button>
                              ) : (
                                <div className="flex w-full items-center gap-2 pt-1 sm:w-auto sm:pt-0 sm:ml-auto">
                                  <input
                                    type="number"
                                    min={0}
                                    inputMode="numeric"
                                    value={customCreditValue}
                                    onChange={(event) => setCustomCreditValue(event.target.value)}
                                    aria-label="Set exact credits"
                                    className="h-10 w-24 rounded-xl border border-white/[0.14] bg-[#16161A] px-3 font-mono text-[13.5px] text-white outline-none focus:border-white/30"
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleSetCustomCredits(user)}
                                    className="inline-flex h-10 items-center justify-center rounded-xl bg-white px-3.5 text-[12.5px] font-semibold text-black disabled:opacity-50"
                                  >
                                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCustomCreditUserId(null);
                                      setCustomCreditValue('');
                                    }}
                                    aria-label="Cancel custom credits"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] text-[#8E8E93] hover:text-white"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <SearchInput
                    value={paymentSearch}
                    onChange={setPaymentSearch}
                    placeholder="Search email or reference"
                  />

                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {PAYMENT_FILTERS.map((filter) => (
                      <FilterPill
                        key={filter.id}
                        active={paymentFilter === filter.id}
                        label={filter.label}
                        onClick={() => setPaymentFilter(filter.id)}
                      />
                    ))}
                  </div>

                  {paymentsError && (
                    <ErrorBanner
                      message={paymentsError}
                      onRetry={() => void loadPayments(adminPassword, paymentFilter, paymentSearch)}
                    />
                  )}

                  {paymentsLoading && !payments ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2].map((idx) => (
                        <SkeletonCard key={idx} className="h-24" />
                      ))}
                    </div>
                  ) : !payments?.length ? (
                    <EmptyState title="No payments found" detail="Adjust filters or check back after a checkout." />
                  ) : (
                    <>
                      {/* Mobile Cards */}
                      <div className="space-y-2.5 lg:hidden">
                        {payments.map((payment) => {
                          const tone = statusTone(payment.status);
                          return (
                            <div
                              key={payment.id}
                              className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-[13.5px] font-semibold text-white">
                                    {payment.email}
                                  </p>
                                  <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
                                    {formatPlanLabel(payment.plan)} · {payment.provider}
                                  </p>
                                </div>
                                <p className="shrink-0 font-mono text-[14px] font-bold text-white">
                                  {formatMinorMoney(payment.amount, payment.currency)}
                                </p>
                              </div>
                              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${badgeClasses(tone)}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(tone)}`} />
                                  {payment.status}
                                </span>
                                <span className="truncate font-mono text-[11px] text-[#71717A]">
                                  {payment.reference}
                                </span>
                              </div>
                              <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
                                {formatDateTime(payment.created_at)}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table */}
                      <div className="hidden overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101013] lg:block">
                        <table className="w-full text-left text-[13px]">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-[11.5px] font-medium text-[#8E8E93]">
                              <th className="px-4 py-3">Customer</th>
                              <th className="px-4 py-3">Plan</th>
                              <th className="px-4 py-3">Amount</th>
                              <th className="px-4 py-3">Provider</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Reference</th>
                              <th className="px-4 py-3">Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06]">
                            {payments.map((payment) => {
                              const tone = statusTone(payment.status);
                              return (
                                <tr key={payment.id} className="hover:bg-white/[0.02]">
                                  <td className="max-w-[210px] truncate px-4 py-3 font-medium text-white">
                                    {payment.email}
                                  </td>
                                  <td className="px-4 py-3 text-[#D4D4D8]">
                                    {formatPlanLabel(payment.plan)}
                                  </td>
                                  <td className="px-4 py-3 font-mono font-semibold text-white">
                                    {formatMinorMoney(payment.amount, payment.currency)}
                                  </td>
                                  <td className="px-4 py-3 capitalize text-[#A1A1AA]">
                                    {payment.provider}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${badgeClasses(tone)}`}
                                    >
                                      <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(tone)}`} />
                                      {payment.status}
                                    </span>
                                  </td>
                                  <td className="max-w-[170px] truncate px-4 py-3 font-mono text-[11.5px] text-[#71717A]">
                                    {payment.reference}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[11.5px] text-[#8E8E93]">
                                    {formatDateTime(payment.created_at)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GROWTH (LEADS | REFERRALS) */}
          {activeTab === 'growth' && (
            <div className="space-y-4">
              <div className="inline-flex w-full rounded-xl border border-white/[0.08] bg-[#101013] p-1 sm:w-auto">
                <SubTabButton
                  active={growthSubTab === 'leads'}
                  label={`Leads${leads ? ` (${leadsTotal})` : ''}`}
                  onClick={() => setGrowthSubTab('leads')}
                />
                <SubTabButton
                  active={growthSubTab === 'referrals'}
                  label={`Referrals${referrals ? ` (${referralsTotal})` : ''}`}
                  onClick={() => setGrowthSubTab('referrals')}
                />
              </div>

              {growthSubTab === 'leads' ? (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <SearchInput
                        value={leadSearch}
                        onChange={setLeadSearch}
                        placeholder="Search lead email"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={exportingType === 'leads'}
                      onClick={() => void handleExportCsv('leads')}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#101013] px-4 text-[13px] font-medium text-white transition-colors hover:border-white/20 disabled:opacity-50"
                    >
                      {exportingType === 'leads' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      <span>Export CSV</span>
                    </button>
                  </div>

                  {leadsError && (
                    <ErrorBanner
                      message={leadsError}
                      onRetry={() => void loadLeads(adminPassword, leadSearch)}
                    />
                  )}

                  {leadsLoading && !leads ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2].map((idx) => (
                        <SkeletonCard key={idx} className="h-24" />
                      ))}
                    </div>
                  ) : !leads?.length ? (
                    <EmptyState title="No leads captured" detail="Saved risk-file emails will appear here." />
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                      {leads.map((lead) => {
                        const copied = copiedLeadId === lead.id;
                        return (
                          <div
                            key={lead.id}
                            className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#101013] p-4"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[14px] font-semibold text-white">
                                {lead.email}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {lead.risk_flag && (
                                  <span className="rounded-full border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-2 py-0.5 text-[11px] font-medium text-[#FBBF24]">
                                    {lead.risk_flag}
                                  </span>
                                )}
                                <span className="rounded-full border border-white/[0.08] bg-[#16161A] px-2 py-0.5 text-[11px] text-[#A1A1AA]">
                                  {formatAppointmentLabel(lead.appointment_window)}
                                </span>
                              </div>
                              <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
                                {formatDateTime(lead.created_at)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyEmail(lead)}
                              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#16161A] px-3 text-[12px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
                            >
                              {copied ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {REFERRAL_FILTERS.map((filter) => (
                      <FilterPill
                        key={filter.id}
                        active={referralFilter === filter.id}
                        label={filter.label}
                        onClick={() => setReferralFilter(filter.id)}
                      />
                    ))}
                  </div>

                  {referralsError && (
                    <ErrorBanner
                      message={referralsError}
                      onRetry={() => void loadReferrals(adminPassword, referralFilter)}
                    />
                  )}

                  {referralsLoading && !referrals ? (
                    <div className="space-y-2.5">
                      {[0, 1, 2].map((idx) => (
                        <SkeletonCard key={idx} className="h-28" />
                      ))}
                    </div>
                  ) : !referrals?.length ? (
                    <EmptyState title="No referrals found" detail="Paid referral commissions will show up here." />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {referrals.map((referral) => {
                        const isPaid = referral.status === 'paid';
                        const tone = statusTone(referral.status);
                        const busy = busyReferralId === referral.id;
                        return (
                          <div
                            key={referral.id}
                            className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-medium text-[#A1A1AA]">
                                  {referral.referrer_email ?? referral.referrer_user_id}
                                  {referral.referrer_code && (
                                    <span className="ml-1.5 font-mono text-[11px] text-[#71717A]">
                                      ({referral.referrer_code})
                                    </span>
                                  )}
                                </p>
                                <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13.5px] font-semibold text-white">
                                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
                                  <span className="truncate">{referral.referred_email}</span>
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="font-mono text-[15px] font-bold text-white">
                                  {formatMinorMoney(referral.commission_amount, referral.currency)}
                                </p>
                                <span
                                  className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium capitalize ${badgeClasses(tone)}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${dotClasses(tone)}`} />
                                  {referral.status}
                                </span>
                              </div>
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                              <span className="font-mono text-[11px] text-[#71717A]">
                                {formatShortDate(referral.created_at)}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleReferralStatus(referral)}
                                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-semibold transition-all active:scale-[0.98] disabled:opacity-50 ${
                                  isPaid
                                    ? 'border border-white/[0.1] bg-[#16161A] text-[#E4E4E7] hover:border-white/25'
                                    : 'bg-white text-black hover:bg-[#F5F5F7]'
                                }`}
                              >
                                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                <span>{isPaid ? 'Mark Pending' : 'Mark Paid'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: SYSTEM */}
          {activeTab === 'system' && (
            <div className="space-y-4 lg:space-y-5">
              {systemError && (
                <ErrorBanner
                  message={systemError}
                  onRetry={() => void loadSystem(adminPassword)}
                />
              )}

              <AiModelTierCard
                currentTier={currentAiTier}
                saving={savingTier}
                onSelect={(tier) => void handleSwitchAiTier(tier)}
                updatedAt={settings?.updated_at ?? null}
                showDetails
              />

              {/* Quick CSV Exports */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                <h2 className="text-[14px] font-semibold text-white">CSV Exports</h2>
                <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
                  Download formula-safe spreadsheets directly to your device.
                </p>
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {EXPORT_ITEMS.map((item) => {
                    const exporting = exportingType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={Boolean(exportingType)}
                        onClick={() => void handleExportCsv(item.id)}
                        className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#16161A] px-3.5 py-2.5 text-left transition-colors hover:border-white/20 disabled:opacity-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-white">
                            {item.label}
                          </p>
                          <p className="truncate text-[11.5px] text-[#8E8E93]">{item.hint}</p>
                        </div>
                        {exporting ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-white" />
                        ) : (
                          <Download className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Live Health & Build Info */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[14px] font-semibold text-white">Live Health & Build Info</h2>
                  {systemLoading && <Loader2 className="h-4 w-4 animate-spin text-[#8E8E93]" />}
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  <InfoTile
                    label="API Status"
                    value={publicHealth?.ok ? 'Healthy' : 'Unknown'}
                    tone={publicHealth?.ok ? 'emerald' : 'zinc'}
                  />
                  <InfoTile
                    label="Payment Mode"
                    value={publicHealth?.paymentMode ?? health?.paymentMode ?? 'Unknown'}
                    tone={(publicHealth?.paymentMode ?? health?.paymentMode) === 'live' ? 'emerald' : 'amber'}
                  />
                  <InfoTile
                    label="AI Model Tier"
                    value={currentAiTier === 'paid' ? 'Paid Models' : 'Free Rotation'}
                    tone={currentAiTier === 'paid' ? 'emerald' : 'amber'}
                  />
                  <InfoTile
                    label="Build ID"
                    value={
                      typeof versionInfo?.buildId === 'string'
                        ? versionInfo.buildId.slice(0, 12)
                        : 'Unavailable'
                    }
                    mono
                  />
                  <InfoTile
                    label="Built At"
                    value={
                      typeof versionInfo?.builtAt === 'string'
                        ? formatDateTime(versionInfo.builtAt)
                        : 'Unavailable'
                    }
                    mono
                  />
                  <InfoTile
                    label="Deepgram"
                    value={publicHealth?.hasDeepgram ?? health?.hasDeepgram ? 'Configured' : 'Missing'}
                    tone={publicHealth?.hasDeepgram ?? health?.hasDeepgram ? 'emerald' : 'red'}
                  />
                  <InfoTile
                    label="OpenRouter"
                    value={publicHealth?.hasOpenRouter ?? health?.hasOpenRouter ? 'Configured' : 'Missing'}
                    tone={publicHealth?.hasOpenRouter ?? health?.hasOpenRouter ? 'emerald' : 'red'}
                  />
                  <InfoTile
                    label="KoraPay"
                    value={publicHealth?.hasKorapay ?? health?.hasKorapay ? 'Configured' : 'Missing'}
                    tone={publicHealth?.hasKorapay ?? health?.hasKorapay ? 'emerald' : 'red'}
                  />
                </div>
              </section>

              {/* Device Security */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 lg:p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#10B981]/25 bg-[#10B981]/10">
                    <ShieldCheck className="h-5 w-5 text-[#10B981]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold text-white">Device Security</h2>
                    <p className="mt-0.5 text-[13px] text-[#A1A1AA]">
                      {getSavedAdminPassword().length > 0
                        ? 'Auto-login enabled on this device.'
                        : 'Password is only kept in memory for this tab.'}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 text-[13.5px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/15"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign out & forget password</span>
                  </button>

                  {onExitToSite && (
                    <button
                      type="button"
                      onClick={onExitToSite}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#16161A] px-4 text-[13.5px] font-medium text-white transition-colors hover:border-white/20"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Open public site</span>
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Sticky Bottom Tab Bar */}
      <nav
        aria-label="Admin navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#09090C]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors ${
                  active ? 'bg-white/[0.08] text-white' : 'text-[#8E8E93] hover:text-[#D4D4D8]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10.5px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Trial Detail Sheet (bottom sheet on mobile, slide-over on desktop) */}
      {selectedSession && (
        <SessionDetailSheet
          session={selectedSession}
          onClose={() => setSelectedSession(null)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-medium shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 ${
            toast.tone === 'error'
              ? 'border-[#EF4444]/35 bg-[#1B1012]/95 text-[#FCA5A5]'
              : toast.tone === 'info'
                ? 'border-white/[0.14] bg-[#16161A]/95 text-[#F5F5F7]'
                : 'border-[#10B981]/35 bg-[#0D1A15]/95 text-[#6EE7B7]'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
          ) : (
            <Check className="h-4 w-4 shrink-0 text-[#10B981]" />
          )}
          <span className="truncate">{toast.text}</span>
        </div>
      )}
    </div>
  );
}

function AiModelTierCard({
  currentTier,
  saving,
  updatedAt,
  showDetails = false,
  onSelect,
}: {
  currentTier: AiModelTier;
  saving: boolean;
  updatedAt: string | null;
  showDetails?: boolean;
  onSelect: (tier: AiModelTier) => void;
}) {
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-[14px] font-semibold text-white">AI Model Tier</h2>
            {saving && (
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#A1A1AA]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving...
              </span>
            )}
          </div>
          <p className="mt-1 text-[12.5px] text-[#8E8E93]">
            {currentTier === 'paid'
              ? 'Routing live interviews and verdicts to paid OpenRouter models.'
              : 'Using zero-cost OpenRouter free model rotation with fallback.'}
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-2 rounded-xl border border-white/[0.08] bg-[#16161A] p-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => onSelect('free')}
            className={`inline-flex min-h-[40px] items-center justify-center rounded-lg px-3.5 text-[13px] font-semibold transition-all disabled:opacity-60 ${
              currentTier === 'free'
                ? 'bg-white text-black shadow'
                : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            Free Rotation
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSelect('paid')}
            className={`inline-flex min-h-[40px] items-center justify-center rounded-lg px-3.5 text-[13px] font-semibold transition-all disabled:opacity-60 ${
              currentTier === 'paid'
                ? 'bg-[#10B981] text-[#050507] shadow'
                : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            Paid Models
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-white/[0.06] pt-3.5 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.06] bg-[#16161A]/60 p-3">
            <p className="text-[12px] font-semibold text-[#FBBF24]">Free OpenRouter</p>
            <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
              Rotates across free-tier models. Lowest operating cost, slightly higher latency spikes during peak traffic.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#16161A]/60 p-3">
            <p className="text-[12px] font-semibold text-[#34D399]">Paid OpenRouter</p>
            <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
              Prioritizes paid high-reliability models for faster follow-ups and sharper debrief rewrites.
            </p>
          </div>
          {updatedAt && (
            <p className="font-mono text-[11px] text-[#71717A] sm:col-span-2">
              Last updated {formatDateTime(updatedAt)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function HealthTile({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#16161A] px-3 py-2.5">
      <p className="truncate text-[11px] text-[#8E8E93]">{label}</p>
      <div className="mt-1 flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-[#10B981]' : 'bg-[#EF4444]'}`} />
        <span className="text-[12.5px] font-semibold text-white">{ok ? 'Ready' : 'Off'}</span>
      </div>
    </div>
  );
}

function InfoTile({
  label,
  value,
  tone,
  mono = false,
}: {
  label: string;
  value: string;
  tone?: 'emerald' | 'amber' | 'red' | 'zinc';
  mono?: boolean;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#16161A] px-3 py-2.5">
      <p className="truncate text-[11px] text-[#8E8E93]">{label}</p>
      <div className="mt-1 flex items-center gap-1.5">
        {tone && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClasses(tone)}`} />}
        <span
          className={`truncate text-[12.5px] font-semibold text-white capitalize ${
            mono ? 'font-mono' : ''
          }`}
        >
          {value}
        </span>
      </div>
    </div>
  );
}

function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#16161A] pr-9 pl-10 text-[14px] text-white placeholder-[#71717A] outline-none transition-colors focus:border-white/25"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#8E8E93] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function FilterPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[36px] shrink-0 rounded-full border px-3.5 text-[12.5px] font-medium transition-colors ${
        active
          ? 'border-white bg-white text-black'
          : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA] hover:border-white/20 hover:text-white'
      }`}
    >
      {label}
    </button>
  );
}

function SubTabButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[38px] flex-1 rounded-lg px-4 text-[13px] font-semibold transition-colors sm:flex-none ${
        active ? 'bg-white text-black' : 'text-[#A1A1AA] hover:text-white'
      }`}
    >
      {label}
    </button>
  );
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FCA5A5]"
    >
      <div className="flex min-w-0 items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-3 text-[12px] font-semibold text-white hover:bg-[#EF4444]/25"
      >
        Retry
      </button>
    </div>
  );
}

function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-white/[0.06] bg-[#101013] ${className}`}
    />
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#101013]/60 px-6 py-12 text-center">
      <p className="text-[14px] font-semibold text-white">{title}</p>
      <p className="mt-1 text-[13px] text-[#8E8E93]">{detail}</p>
    </div>
  );
}

function EmptyInline({ text }: { text: string }) {
  return <p className="py-6 text-center text-[13px] text-[#71717A]">{text}</p>;
}

function SessionDetailSheet({
  session,
  onClose,
}: {
  session: AdminSession;
  onClose: () => void;
}) {
  const intakeEntries =
    session.intake && typeof session.intake === 'object'
      ? Object.entries(session.intake as Record<string, unknown>).filter(
          ([, v]) => v !== null && v !== undefined && String(v).trim() !== '',
        )
      : [];
  const verdict = session.verdict;
  const verdictTone = verdict ? statusTone(verdict.verdict_status) : 'zinc';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <button
        type="button"
        aria-label="Close trial details"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Trial details"
        className="relative z-10 flex max-h-[92dvh] w-full flex-col rounded-t-3xl border-t border-white/[0.1] bg-[#0B0B0E] shadow-[0_-16px_60px_rgba(0,0,0,0.8)] lg:h-full lg:max-h-none lg:max-w-xl lg:rounded-none lg:border-t-0 lg:border-l"
      >
        {/* Sheet Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                {formatVisaLabel(session.intake as Record<string, unknown> | null)}
              </span>
              <span className="text-[12px] text-[#A1A1AA]">
                {formatOfficerMode(session.officer_mode)} · {session.input_mode}
              </span>
            </div>
            <h3 className="mt-1.5 truncate text-[15px] font-bold text-white">
              {session.user_email ?? `Anon ${session.anonymous_session_id}`}
            </h3>
            <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
              {session.id} · {formatDateTime(session.created_at)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#16161A] text-[#D4D4D8] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* Verdict Summary */}
          {verdict ? (
            <section className={`rounded-2xl border p-4 ${badgeClasses(verdictTone)}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] opacity-80">
                    Verdict
                  </p>
                  <p className="mt-0.5 text-[16px] font-bold">
                    {verdict.verdict_status.replaceAll('_', ' ')}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[24px] font-bold leading-none">
                    {verdict.readiness_score}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-80">score</p>
                </div>
              </div>
              {verdict.fatal_moment_summary && (
                <p className="mt-3 border-t border-current/15 pt-2.5 text-[13px] leading-relaxed text-[#F5F5F7]">
                  <span className="font-semibold">Fatal moment (T{verdict.fatal_moment_turn}): </span>
                  {verdict.fatal_moment_summary}
                </p>
              )}
            </section>
          ) : (
            <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#A1A1AA]">
                  Stage: <span className="font-mono text-white">{session.stage}</span>
                </span>
                <span className="font-mono text-[13px] font-semibold text-white">
                  {session.readiness_score !== null ? `${session.readiness_score}/100` : 'No verdict yet'}
                </span>
              </div>
              {session.risk_flag && (
                <p className="mt-2 text-[12.5px] text-[#FBBF24]">Risk flag: {session.risk_flag}</p>
              )}
            </section>
          )}

          {/* Intake Summary */}
          {intakeEntries.length > 0 && (
            <section>
              <h4 className="mb-2.5 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[#8E8E93]">
                Intake Profile
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {intakeEntries.map(([key, value]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-white/[0.06] bg-[#101013] px-3 py-2"
                  >
                    <p className="text-[10.5px] text-[#71717A]">{humanizeKey(key)}</p>
                    <p className="mt-0.5 truncate text-[12.5px] font-medium text-white">
                      {typeof value === 'boolean'
                        ? value
                          ? 'Yes'
                          : 'No'
                        : String(value).replaceAll('_', ' ')}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Turn-by-turn Transcript */}
          <section>
            <h4 className="mb-2.5 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[#8E8E93]">
              Transcript ({session.turns?.length ?? 0} turns)
            </h4>

            {!session.turns?.length ? (
              <div className="rounded-xl border border-white/[0.06] bg-[#101013] p-4 text-center text-[13px] text-[#71717A]">
                No transcript turns saved for this trial.
              </div>
            ) : (
              <div className="space-y-2.5">
                {session.turns.map((turn, idx) => {
                  const isOfficer = turn.role === 'officer';
                  return (
                    <div
                      key={`${turn.turnNumber}-${turn.role}-${idx}`}
                      className={`rounded-2xl border p-3.5 ${
                        isOfficer
                          ? 'border-white/[0.08] bg-[#101013]'
                          : 'border-[#10B981]/20 bg-[#0D1613]'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`font-semibold uppercase tracking-[0.06em] ${
                            isOfficer ? 'text-[#FBBF24]' : 'text-[#34D399]'
                          }`}
                        >
                          {isOfficer ? 'Officer' : 'Applicant'} · T{turn.turnNumber}
                        </span>
                        <span className="font-mono text-[#71717A]">
                          {typeof turn.hesitationSeconds === 'number'
                            ? `${turn.hesitationSeconds.toFixed(1)}s wait`
                            : ''}
                          {typeof turn.hesitationSeconds === 'number' &&
                          typeof turn.durationSeconds === 'number'
                            ? ' · '
                            : ''}
                          {typeof turn.durationSeconds === 'number'
                            ? `${turn.durationSeconds.toFixed(1)}s`
                            : ''}
                        </span>
                      </div>
                      <p className="text-[13.5px] leading-relaxed text-[#F5F5F7]">{turn.text}</p>
                      {turn.internalRiskNote && (
                        <p className="mt-2 border-t border-white/[0.06] pt-1.5 text-[11.5px] text-[#FBBF24]">
                          Note: {turn.internalRiskNote}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
