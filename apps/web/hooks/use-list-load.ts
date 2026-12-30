import { useEffect, useState, useSyncExternalStore } from 'react';
import { onlineManager, type UseQueryResult } from '@tanstack/react-query';

/**
 * What a list on an account page can honestly say about itself
 * (`FEAT-ACCOUNT-LOAD-STATES`). `ready` is the only phase in which "you have
 * none" may be said, because only then has the server answered.
 */
export interface ListLoad {
  phase: 'loading' | 'failed' | 'offline' | 'ready';
  /** A list is on screen, but its last refresh failed or is paused offline. */
  outOfDate: boolean;
  /** False while the browser reports no connection, when asking can't help. */
  online: boolean;
  /** A request is running, so asking again would do nothing new. */
  busy: boolean;
  error: unknown;
  /** Goes up with each failure, so that a repeat can be announced again. */
  failures: number;
  retry: () => void;
}

export function useListLoad(query: UseQueryResult<unknown>, owner: string | undefined): ListLoad {
  const online = useSyncExternalStore(
    (notify) => onlineManager.subscribe(notify),
    () => onlineManager.isOnline(),
    () => true,
  );
  const { data, error, fetchStatus, errorUpdateCount, refetch } = query;

  // Asking again clears the error of a list that has nothing to show. The
  // customer would see their message turn back into "Loading", so the last one
  // is kept until there is an answer. It belongs to one person only.
  const [kept, setKept] = useState<{ owner: string | undefined; error: unknown } | null>(null);
  useEffect(() => {
    if (error) setKept({ owner, error });
    else if (data !== undefined) setKept(null);
  }, [error, data, owner]);
  const lastError = error ?? (kept?.owner === owner ? kept?.error : null) ?? null;

  let phase: ListLoad['phase'] = 'loading';
  if (data !== undefined) phase = 'ready';
  else if (!online && fetchStatus !== 'fetching') phase = 'offline';
  else if (lastError) phase = 'failed';

  return {
    phase,
    outOfDate: data !== undefined && (Boolean(error) || (!online && fetchStatus === 'paused')),
    online,
    busy: fetchStatus !== 'idle',
    error: lastError,
    failures: errorUpdateCount,
    retry: () => void refetch(),
  };
}
