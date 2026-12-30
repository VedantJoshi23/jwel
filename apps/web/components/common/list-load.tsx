'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorKind } from '@/components/common/error-state';
import type { ListLoad } from '@/hooks/use-list-load';

const REASON = {
  slow: 'The shop took too long to answer.',
  unreachable: "We couldn't reach the shop. Check your internet.",
  ours: 'This one is on us.',
};

/** Long enough for a screen reader to notice an empty region before it fills. */
const REGION_SETTLES_MS = 100;

/**
 * Says that a list could not load, that the connection is lost, or that the
 * list on screen may be out of date (`FEAT-ACCOUNT-LOAD-STATES`). It says
 * nothing when there is nothing wrong.
 *
 * Screen readers announce a change inside the polite `status` region only if
 * the region was there before the change. So keep this mounted from the start;
 * and when a tab opens on a list already in trouble, the region comes first and
 * its words a moment later.
 */
export function LoadNotice({
  load,
  name,
  failed = `We couldn't load your ${name}.`,
  offline = `Your connection is lost. Your ${name} will load when it is back.`,
  outOfDate = 'This may be out of date.',
  hidden = false,
}: {
  load: ListLoad;
  /** Reads after "your": "orders", "saved addresses". */
  name: string;
  failed?: string;
  offline?: string;
  outOfDate?: string;
  /** The list doesn't matter to what is on screen, so say nothing about it. */
  hidden?: boolean;
}) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), REGION_SETTLES_MS);
    return () => clearTimeout(timer);
  }, []);

  const hasFailed = !hidden && load.phase === 'failed';
  const isOffline = !hidden && settled && load.phase === 'offline';
  const isOld = !hidden && settled && load.outOfDate;
  const shown = hasFailed || isOffline || isOld;

  return (
    <div className={shown ? 'mb-6 flex flex-wrap items-center gap-x-4 gap-y-3' : undefined}>
      <div>
        {hasFailed && (
          // A new key for each failure, so that the second one is announced too.
          <div key={load.failures} role="alert">
            <p className="font-medium">{failed}</p>
            <p className="text-sm text-ink-secondary">{REASON[errorKind(load.error)]}</p>
          </div>
        )}
        <div role="status" className="text-ink-secondary">
          {isOffline && <p>{offline}</p>}
          {isOld && <p key={load.failures}>{outOfDate}</p>}
        </div>
      </div>
      {(hasFailed || (isOld && load.online)) && (
        // `aria-disabled`, not `loading`: a disabled button drops keyboard focus.
        <Button
          variant="secondary"
          size="s"
          data-retry
          aria-busy={load.busy || undefined}
          aria-disabled={load.busy || undefined}
          className={load.busy ? 'opacity-50' : undefined}
          onClick={() => {
            if (!load.busy) load.retry();
          }}
        >
          Try again
          <span className="sr-only"> to load your {name}</span>
        </Button>
      )}
    </div>
  );
}

/**
 * Holds a list and its notices. When "Try again" works, the button goes away;
 * if it had keyboard focus, focus moves here instead of being lost
 * (`STD-ACCESSIBILITY` rule 3). If the customer has moved on, it is left alone.
 */
export function ListRegion({ name, children }: { name: string; children: React.ReactNode }) {
  const region = useRef<HTMLDivElement>(null);
  const focusedRetry = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!focusedRetry.current || focusedRetry.current.isConnected) return;
    focusedRetry.current = null;
    if (document.activeElement === document.body) region.current?.focus({ preventScroll: true });
  });

  return (
    <div
      ref={region}
      role="group"
      aria-label={`Your ${name}`}
      tabIndex={-1}
      onFocus={(event) => {
        focusedRetry.current = event.target.closest<HTMLElement>('[data-retry]');
      }}
      onBlur={() => {
        // Switching to another window also blurs, but the button keeps its place.
        if (document.hasFocus()) focusedRetry.current = null;
      }}
    >
      {children}
    </div>
  );
}
