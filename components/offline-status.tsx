'use client';

import {useCallback, useEffect, useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {format, isToday} from 'date-fns';
import {CloudUpload, TriangleAlert, WifiOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {
  canReachServer,
  discardLog,
  getOfflineState,
  getServerOfflineState,
  openOutbox,
  sendQueuedLogs,
  setOffline,
  subscribeOffline,
} from '@/lib/offline/outbox';

/** A page older than this when it opens is the copy saved on the device. */
const SAVED_COPY_AGE_MS = 60_000;
const RETRY_MS = 15_000;

export function useOfflineState() {
  return useSyncExternalStore(subscribeOffline, getOfflineState, getServerOfflineState);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (process.env.NODE_ENV === 'production') {
    const registration = await navigator.serviceWorker.register('/sw.js');
    // Keeps the saved pages recent even if nothing is logged.
    registration.active?.postMessage('refresh');
    return;
  }
  // One left by a production build on this port would serve old files.
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
}

type OfflineStatusProps = {
  userId: string;
  /** When the server made this page. */
  renderedAt: number;
};

/**
 * Makes the app work offline: installs the service worker, sends logs kept on
 * the device once there's a connection, and says so while there isn't.
 */
export function OfflineStatus({userId, renderedAt}: OfflineStatusProps) {
  const router = useRouter();
  const {offline, logs} = useOfflineState();
  const waiting = logs.filter((log) => !log.error);
  const rejected = logs.filter((log) => log.error);
  const retrying = offline || waiting.length > 0;

  const sync = useCallback(async () => {
    if (!(await canReachServer())) {
      setOffline(true);
      return;
    }
    const wasOffline = getOfflineState().offline;
    const sent = await sendQueuedLogs();
    setOffline(false);
    if (wasOffline || sent > 0) router.refresh();
  }, [router]);

  useEffect(() => {
    registerServiceWorker().catch(() => {
      // Without one (e.g. over plain HTTP) the app just needs a connection.
    });
  }, []);

  useEffect(() => openOutbox(userId), [userId]);

  // Only as the page opens: later renders come from the server.
  useEffect(() => {
    if (!navigator.onLine || Date.now() - renderedAt > SAVED_COPY_AGE_MS) setOffline(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => void sync();
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [sync]);

  useEffect(() => {
    if (!retrying) return;
    const retry = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    retry();
    const interval = setInterval(retry, RETRY_MS);
    document.addEventListener('visibilitychange', retry);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [retrying, sync]);

  if (!retrying && rejected.length === 0) return null;

  return (
    <div
      role="status"
      aria-label="Connection"
      className="mb-6 space-y-2 rounded-xl border border-border bg-muted p-3 text-sm group-has-data-log-review/page:hidden group-has-data-workout/page:hidden"
    >
      {offline && (
        <p className="flex gap-2">
          <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-medium">You&apos;re offline.</span> Showing what was saved{' '}
            {format(renderedAt, isToday(renderedAt) ? "'at' h:mm a" : "EEE d MMM 'at' h:mm a")}.
            You can still log food, exercise and measurements.
          </span>
        </p>
      )}
      {waiting.length > 0 && (
        <p className="flex gap-2">
          <CloudUpload aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 wrap-break-word">
            Saved on this device, not in your totals yet:{' '}
            {waiting.map((log) => log.label).join(', ')}
          </span>
        </p>
      )}
      {rejected.map((log) => (
        <p key={log.id} className="flex items-center gap-2">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 wrap-break-word">
            Couldn&apos;t log {log.label}: {log.error}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Dismiss ${log.label}`}
            onClick={() => discardLog(log.id)}
          >
            Dismiss
          </Button>
        </p>
      ))}
    </div>
  );
}
