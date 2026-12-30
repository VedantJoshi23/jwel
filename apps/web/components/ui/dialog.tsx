'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The one place that imports Radix Dialog (`ADR-0028`, revisit criteria). It
 * brings the focus trap, focus restored on close, Escape, scroll lock and
 * `aria-modal`. Position, size and entrance belong to each caller.
 */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogDescription = DialogPrimitive.Description;

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/40 motion-safe:animate-[fade-in_180ms_ease-out]" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn('fixed z-[70] bg-surface shadow-glass-lg', className)}
      {...props}
    />
  </DialogPrimitive.Portal>
));
DialogContent.displayName = 'DialogContent';

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('font-display text-lg font-bold', className)} {...props} />
));
DialogTitle.displayName = 'DialogTitle';

/** The cross in the corner. `label` says what it closes. */
export function DialogCloseIcon({
  label,
  ...props
}: { label: string } & Omit<React.ComponentPropsWithoutRef<typeof DialogPrimitive.Close>, 'children'>) {
  return (
    <DialogPrimitive.Close
      aria-label={label}
      className="text-ink-secondary transition-colors hover:text-ink-primary"
      {...props}
    >
      <X className="h-5 w-5" aria-hidden="true" />
    </DialogPrimitive.Close>
  );
}
