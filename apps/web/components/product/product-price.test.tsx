import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { ProductPrice } from './product-price';

const variants = (...prices: number[]) => prices.map((basePriceMinorUnits) => ({ basePriceMinorUnits }));

describe('ProductPrice — FEAT-CLAIMS-GATE criteria 8 and 9', () => {
  it('shows one price when every option costs the same', () => {
    const { container } = render(<ProductPrice variants={variants(250000, 250000)} />);
    expect(container).toHaveTextContent(/^₹2,500$/);
  });

  it('shows "From" and the lowest price, and presents no other price as a saving', () => {
    const { container } = render(<ProductPrice variants={variants(400000, 150000)} />);
    expect(container).toHaveTextContent(/^From ₹1,500$/);
  });
});
