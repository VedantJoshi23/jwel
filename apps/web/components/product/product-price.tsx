import type { ProductVariant } from '@/lib/api/types';
import { formatMinorUnits } from '@/lib/money';
import { priceRange } from '@/lib/price-range';

/** The product page's headline price. The chosen option's own price is in AddToCart. */
export function ProductPrice({ variants }: { variants: Pick<ProductVariant, 'basePriceMinorUnits'>[] }) {
  const { lowest, varies } = priceRange(variants);
  return (
    <p className="mt-7 font-display text-4xl font-bold text-brand-ink">
      {varies && <span className="text-xl">From </span>}
      {formatMinorUnits(lowest)}
    </p>
  );
}
