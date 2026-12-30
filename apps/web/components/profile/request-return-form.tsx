'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogCloseIcon,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api/client';
import { createReturn } from '@/lib/api/returns';
import type { CustomerReturn, OrderItem, ReturnReason } from '@/lib/api/types';

const REASONS: Array<{ value: ReturnReason; label: string }> = [
  { value: 'SIZE_ISSUE', label: 'It does not fit' },
  { value: 'DAMAGED', label: 'It arrived damaged' },
  { value: 'NOT_AS_DESCRIBED', label: 'It is not as described' },
  { value: 'CHANGED_MIND', label: 'I changed my mind' },
  { value: 'OTHER', label: 'Something else' },
];

/**
 * `DOM-RETURNS` §4 — the storefront may expose **request and status only.**
 *
 * There is no cancel control here, and none may be added: Invariant 6 says a
 * customer may not cancel a pending request nor re-request after a rejection,
 * and exceptions are handled out of band. The domain spec calls a cancel button
 * "the natural thing for a frontend developer to add", which is exactly why
 * this comment and the test guarding it both exist.
 *
 * A dialog, like the bag drawer (`ADR-0028`): the control stays on the
 * page, so focus has somewhere to return to. Once a request is accepted the
 * control is replaced, and the page moves focus to what replaced it.
 */
export function RequestReturnForm({
  token,
  item,
  onRequested,
}: {
  token: string;
  item: OrderItem;
  /** Given the server's own record of the request it accepted. */
  onRequested: (created: CustomerReturn) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReturnReason>('SIZE_ISSUE');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const reasonField = useRef<HTMLSelectElement>(null);

  function handleOpenChange(next: boolean) {
    // Stays open while the request is on its way: closing would not stop it,
    // and a refusal would then have nowhere to be read.
    if (submitting) return;
    setError('');
    setOpen(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const created = await createReturn(token, { orderItemId: item.id, reason, notes: notes.trim() || undefined });
      setOpen(false);
      onRequested(created);
    } catch (err) {
      // The API's own message, not a generic one. It is the only place that
      // knows *why* — most often that the return window has closed, and it
      // names the date it closed on.
      setError(err instanceof ApiError ? err.message : 'We could not start that return.');
    } finally {
      setSubmitting(false);
    }
  }

  // `aria-disabled`, not `disabled`: a disabled button drops keyboard focus.
  const waiting = {
    'aria-disabled': submitting || undefined,
    className: submitting ? 'opacity-50' : undefined,
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="s">
          Request a return
        </Button>
      </DialogTrigger>
      <DialogContent
        className="left-1/2 top-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-m p-5 motion-safe:animate-[fade-in_180ms_ease-out]"
        onOpenAutoFocus={(event) => {
          // The first question, not the close button that comes before it.
          event.preventDefault();
          reasonField.current?.focus();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Request a return</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-ink-secondary">
              {item.productNameSnapshot}
            </DialogDescription>
          </div>
          <DialogCloseIcon label="Close this form" aria-disabled={submitting || undefined} />
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="text-sm font-medium" htmlFor={`reason-${item.id}`}>
              Why are you returning this?
            </label>
            <select
              ref={reasonField}
              id={`reason-${item.id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value as ReturnReason)}
              className="mt-1 h-11 w-full rounded-sm border border-border bg-surface px-3 text-sm"
            >
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-sm font-medium" htmlFor={`notes-${item.id}`}>
              Anything else we should know? (optional)
            </label>
            <Input
              id={`notes-${item.id}`}
              className="mt-1"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-feedback-error">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <Button type="submit" size="s" aria-busy={submitting || undefined} {...waiting}>
              Request return
            </Button>
            {/*
              Closes this form. It does not cancel anything — no request exists
              yet, and once one does it cannot be withdrawn (Invariant 6).
            */}
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="s" {...waiting}>
                Not now
              </Button>
            </DialogClose>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
