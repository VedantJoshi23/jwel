import Image from 'next/image';
import Link from 'next/link';
import { formatMinorUnits } from '@/lib/money';
import { getProductStockImage } from '@/lib/jewellery-images';
import type { RecommendedProduct } from '@/lib/api/types';

/**
 * Human-readable form of the API's `RecommendationReason`
 * (`FEAT-RECOMMENDATION-RAILS` §11) — the "why am I seeing this" a shopper
 * can read, and the same vocabulary a future admin-facing debug view or
 * support answer should reuse rather than re-deriving its own wording.
 */
const REASON_LABEL: Record<NonNullable<RecommendedProduct['reason']>, string> = {
  co_purchased: 'Often bought with your picks',
  category_affinity: 'Because you shop this category',
  trending: 'Trending now',
  bestseller: 'Bestseller',
};

/**
 * A row of recommended products.
 *
 * **Renders nothing when there is nothing to show.** A rail headed
 * "Frequently bought together" above an empty strip tells a shopper the shop is
 * broken; saying nothing tells them nothing, which is the honest answer when
 * there is no signal yet. The catalogue is small and the order history is
 * thin, so empty is the common case rather than the edge one
 * (`DOM-RECOMMENDATION` §8.2).
 */
export function ProductRail({
  title,
  products,
}: {
  title: string;
  products: RecommendedProduct[];
}) {
  if (products.length === 0) return null;

  return (
    <section className="py-10">
      <h2 className="mb-5 font-display text-2xl font-bold">{title}</h2>
      {/* A list, so a screen reader announces how many there are before
          reading them out. */}
      <ul className="grid grid-cols-2 gap-6 md:grid-cols-4">
        {products.map((product) => (
          <li key={product.productId}>
            <Link href={`/product/${product.slug}`} className="group block">
              <div className="relative aspect-square overflow-hidden bg-surface-alt">
                <Image
                  // The product's own photograph when it has one. This rail
                  // shipped using the stock image unconditionally, while the
                  // API had been sending a usable ref all along.
                  src={product.thumbnailUrl ?? getProductStockImage(product.slug)}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 25vw, 50vw"
                  className="object-cover transition-transform group-hover:scale-105"
                />
              </div>
              <p className="mt-2 text-sm font-medium">{product.name}</p>
              <p className="text-sm text-ink-secondary">
                {(product.priceMaxMinorUnits ?? 0) > product.priceMinMinorUnits && 'From '}
                {formatMinorUnits(product.priceMinMinorUnits)}
              </p>
              {product.reason && (
                <p className="mt-0.5 text-xs text-ink-muted">{REASON_LABEL[product.reason]}</p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
