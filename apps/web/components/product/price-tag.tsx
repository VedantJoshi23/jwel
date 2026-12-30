import { formatMinorUnits } from '@/lib/money';
import { cn } from '@/lib/utils';

/**
 * Displays a product price on the price-bg background. Figures render in
 * font-mono (IBM Plex Mono) — see globals.css's --font-mono.
 *
 * There is deliberately no struck-out price or "% OFF" here: the system stores
 * no reference price to compare with (FEAT-CLAIMS-GATE criterion 8).
 */
export function PriceTag({
  amountMinorUnits,
  from = false,
  className,
}: {
  amountMinorUnits: number;
  /** The amount is the lowest of several option prices. */
  from?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1', className)}>
      <span className="inline-block bg-price-bg px-3 py-1 font-mono text-sm font-bold text-brand-ink">
        {from && 'From '}
        {formatMinorUnits(amountMinorUnits)}
      </span>
    </div>
  );
}
