'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { getDashboardLatestAuditIdAction } from '@/features/ledger/actions';

/**
 * Keeps /dashboard automatically updated when expenses, settlements, or memberships
 * change in any of the user's groups while the tab is visible.
 */
export function DashboardLiveSync({ latestAuditEventId }: { latestAuditEventId: string }) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = React.useTransition();
  const latestRef = React.useRef(latestAuditEventId);
  const pollingRef = React.useRef(false);

  React.useEffect(() => {
    latestRef.current = latestAuditEventId;
  }, [latestAuditEventId]);

  React.useEffect(() => {
    let active = true;

    async function check() {
      if (!active || pollingRef.current || isRefreshing) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      pollingRef.current = true;
      try {
        const res = await getDashboardLatestAuditIdAction();
        if (!active || !res.ok) return;
        if (res.data.latestAuditId !== latestRef.current) {
          latestRef.current = res.data.latestAuditId;
          startRefresh(() => {
            router.refresh();
          });
        }
      } catch {
        // Ignore transient fetch aborts during navigation or dev reloads.
      } finally {
        pollingRef.current = false;
      }
    }

    const intervalId = window.setInterval(() => {
      void check();
    }, 5000);

    function onVisible() {
      if (document.visibilityState === 'visible') {
        void check();
      }
    }
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isRefreshing, router]);

  return null;
}
