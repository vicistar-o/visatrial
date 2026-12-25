import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  applyPendingUpdateIfSafe,
  checkForAppUpdate,
  subscribeToPendingUpdate,
  triggerPendingUpdateNow,
} from '../lib/appUpdater';

function checkIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname;
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function AppUpdateWatcher() {
  const [pendingBuildId, setPendingBuildId] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);

  useEffect(() => {
    return subscribeToPendingUpdate((nextBuildId) => {
      setPendingBuildId(nextBuildId);
    });
  }, []);

  useEffect(() => {
    const onRouteChange = () => {
      setIsAdminRoute(checkIsAdminRoute());
      if (applyPendingUpdateIfSafe()) {
        return;
      }
      void checkForAppUpdate();
    };

    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('vt:route', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('vt:route', onRouteChange);
    };
  }, []);

  if (!pendingBuildId || dismissedBuildId === pendingBuildId) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-2xl border border-white/[0.12] bg-[#101013]/95 px-4 py-3 font-sans text-[#F5F5F7] shadow-[0_18px_45px_rgba(0,0,0,0.8)] backdrop-blur-md ${
        isAdminRoute ? 'top-[4.25rem] lg:top-auto lg:bottom-4' : 'bottom-4'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-white">App update ready</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[#8E8E93]">
            Loads automatically once you finish here.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={triggerPendingUpdateNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-[12px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Update</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss update notice"
            onClick={() => setDismissedBuildId(pendingBuildId)}
            className="rounded-lg p-1 text-[#71717A] transition-colors hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
