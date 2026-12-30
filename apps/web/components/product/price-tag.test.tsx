import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { PriceTag } from './price-tag';

describe('PriceTag', () => {
  it('renders the formatted price', () => {
    const { container } = render(<PriceTag amountMinorUnits={259900} />);
    expect(container).toHaveTextContent(/^₹2,599$/);
  });

  it('says "From" when the amount is the lowest of several', () => {
    const { container } = render(<PriceTag amountMinorUnits={199900} from />);
    expect(container).toHaveTextContent(/^From ₹1,999$/);
  });
});
