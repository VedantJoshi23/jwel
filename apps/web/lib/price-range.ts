/** The lowest price among a product's options, and whether they differ. */
export function priceRange(variants: { basePriceMinorUnits: number }[]): { lowest: number; varies: boolean } {
  const prices = variants.map((v) => v.basePriceMinorUnits);
  const lowest = Math.min(...prices);
  return { lowest, varies: Math.max(...prices) > lowest };
}
