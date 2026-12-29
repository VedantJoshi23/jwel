import { beforeEach, describe, expect, it, vi } from 'vitest';
import sitemap from './sitemap';
import { getProducts } from '@/lib/api/products';

vi.mock('@/lib/api/products', () => ({ getProducts: vi.fn() }));
const products = vi.mocked(getProducts);

const productUrls = async () => (await sitemap()).map((e) => e.url).filter((u) => u.includes('/product/'));

describe('sitemap', () => {
  beforeEach(() => {
    products.mockReset();
  });

  it('lists an ordinary product at its page address', async () => {
    products.mockResolvedValue({ items: [{ slug: 'diamond-halo-ring' }] } as never);
    expect(await productUrls()).toEqual(['http://localhost:3000/product/diamond-halo-ring']);
  });

  it('encodes a slug, because Next writes the address into the XML as it is', async () => {
    products.mockResolvedValue({ items: [{ slug: 'a</loc>&b' }] } as never);
    const [url] = await productUrls();
    expect(url).not.toMatch(/[<>&]/);
  });

  it('still lists the static pages when products cannot be loaded', async () => {
    products.mockRejectedValue(new Error('down'));
    const entries = await sitemap();
    expect(entries.length).toBeGreaterThan(1);
    expect(await productUrls()).toEqual([]);
  });
});
