// Logs made without a connection. They wait on the device, per user, and are
// sent once the server can be reached again.
import {nanoid} from 'nanoid';
import {LOG_AGE_HEADER, LOG_ID_HEADER} from '@/lib/offline/log-headers';

export type QueuedLog = {
  id: string;
  /** The API route that saves it. */
  url: string;
  body: unknown;
  /** What was logged, to show while it waits, e.g. "Banana". */
  label: string;
  queuedAt: number;
  /** Why the server turned it down; it isn't sent again. */
  error?: string;
};

export type OfflineState = {
  /** The server couldn't be reached last time. */
  offline: boolean;
  logs: readonly QueuedLog[];
};

/** Gives up on a weak signal, which can otherwise hang for minutes. */
const SEND_TIMEOUT_MS = 10_000;
const PING_TIMEOUT_MS = 5_000;

const SERVER_STATE: OfflineState = {offline: false, logs: []};
let state = SERVER_STATE;
let storageKey: string | null = null;
const listeners = new Set<() => void>();

export const getOfflineState = () => state;
export const getServerOfflineState = () => SERVER_STATE;

export function subscribeOffline(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(changes: Partial<OfflineState>) {
  state = {...state, ...changes};
  for (const listener of listeners) listener();
}

export function setOffline(offline: boolean) {
  if (state.offline !== offline) update({offline});
}

function readLogs(): QueuedLog[] {
  if (!storageKey) return [];
  try {
    const logs: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(logs) ? logs : [];
  } catch {
    return [];
  }
}

/** Changes the stored logs; false if the browser wouldn't save them. */
function changeLogs(change: (logs: QueuedLog[]) => QueuedLog[]): boolean {
  if (!storageKey) return false;
  // Read again first, as another tab may have changed them.
  const logs = change(readLogs());
  try {
    localStorage.setItem(storageKey, JSON.stringify(logs));
  } catch {
    return false;
  }
  update({logs});
  return true;
}

/** Opens the user's own queue, so logs never end up in someone else's account. */
export function openOutbox(userId: string) {
  storageKey = `clearcalorie-outbox:${userId}`;
  const reload = () => update({logs: readLogs()});
  reload();
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) reload();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** Forgets a log that hasn't been sent. */
export function discardLog(id: string) {
  changeLogs((logs) => logs.filter((log) => log.id !== id));
}

/** Nothing answered, or only a proxy (or the service worker) in its place. */
export function isUnreachable(response: Response) {
  return response.status > 500;
}

/** The server's answer, or null when it couldn't be reached. */
async function send(
  {id, url, body}: Pick<QueuedLog, 'id' | 'url' | 'body'>,
  ageMs?: number,
): Promise<Response | null> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [LOG_ID_HEADER]: id,
      ...(ageMs !== undefined && {[LOG_AGE_HEADER]: String(Math.max(0, ageMs))}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  }).catch(() => null);
  return response && !isUnreachable(response) ? response : null;
}

/**
 * Saves a log. Without a connection it's kept on the device to send later,
 * and the result is 'queued' instead of the server's answer.
 */
export async function postLog(
  url: string,
  body: unknown,
  label: string,
): Promise<Response | 'queued'> {
  const log: QueuedLog = {id: nanoid(), url, body, label, queuedAt: Date.now()};
  const response = await send(log);
  if (response) return response;

  setOffline(true);
  if (changeLogs((logs) => [...logs, log])) return 'queued';
  return new Response(
    JSON.stringify({error: "You're offline, and this browser can't save it for later."}),
    {status: 503},
  );
}

let sending: Promise<number> | null = null;

/** Sends the waiting logs, oldest first. Resolves with how many were saved. */
export function sendQueuedLogs(): Promise<number> {
  sending ??= sendAll().finally(() => {
    sending = null;
  });
  return sending;
}

async function sendAll() {
  let sent = 0;
  for (const log of readLogs()) {
    if (log.error) continue;
    const response = await send(log, Date.now() - log.queuedAt);
    // Signed out, or the connection dropped again: keep the rest for later.
    if (!response || response.status === 401) break;
    if (response.ok) {
      discardLog(log.id);
      sent++;
    } else if (response.status < 500 && response.status !== 429) {
      const payload = await response.json().catch(() => null);
      const error = typeof payload?.error === 'string' ? payload.error : 'Not accepted';
      changeLogs((logs) => logs.map((item) => (item.id === log.id ? {...item, error} : item)));
    }
  }
  return sent;
}

/** Whether the server answers. navigator.onLine only knows about the network. */
export async function canReachServer(): Promise<boolean> {
  const response = await fetch('/manifest.webmanifest', {
    method: 'HEAD',
    cache: 'no-store',
    signal: AbortSignal.timeout(PING_TIMEOUT_MS),
  }).catch(() => null);
  return response?.ok ?? false;
}
