import { act, render, screen, waitFor } from '@testing-library/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import { QueryProvider } from './query-provider';
import { accountQueryKey } from '@/lib/account-query-key';
import { useAuthStore } from '@/lib/auth-store';
import type { AuthUser } from '@/lib/api/types';

const alice: AuthUser = { id: 'alice', email: 'a@example.test', name: 'Alice', role: 'CUSTOMER' };
const bob: AuthUser = { id: 'bob', email: 'b@example.test', name: 'Bob', role: 'CUSTOMER' };
const session = () => useAuthStore.getState();

let cachedKeys: () => unknown[];

function Addresses() {
  const user = useAuthStore((s) => s.user);
  const client = useQueryClient();
  cachedKeys = () => client.getQueryCache().getAll().map((q) => q.queryKey);
  const { data } = useQuery({
    queryKey: accountQueryKey(user?.id, 'addresses'),
    // Bob's request never answers, so anything shown to him came from the cache.
    queryFn: () => (user?.id === 'alice' ? Promise.resolve('12 Alice Lane') : new Promise<string>(() => {})),
    enabled: Boolean(user),
  });
  useQuery({ queryKey: ['products'], queryFn: () => Promise.resolve('public') });
  return <p>{data ?? 'nothing'}</p>;
}

const renderAs = async (user: AuthUser) => {
  act(() => session().setSession('token', user));
  render(<QueryProvider><Addresses /></QueryProvider>);
  await screen.findByText('12 Alice Lane');
};

describe('QueryProvider', () => {
  beforeEach(() => session().logout());

  it('shows the next person nothing of the last one after logging out', async () => {
    await renderAs(alice);
    act(() => session().logout());
    expect(screen.queryByText('12 Alice Lane')).toBeNull();
    act(() => session().setSession('token-b', bob));
    expect(screen.queryByText('12 Alice Lane')).toBeNull();
    expect(JSON.stringify(cachedKeys())).not.toContain('alice');
  });

  it('does the same when one person signs in over another', async () => {
    await renderAs(alice);
    act(() => session().setSession('token-b', bob));
    expect(screen.queryByText('12 Alice Lane')).toBeNull();
    expect(JSON.stringify(cachedKeys())).not.toContain('alice');
  });

  it('keeps the cache when the same person gets a new token', async () => {
    await renderAs(alice);
    act(() => session().setSession('token-2', alice));
    expect(screen.getByText('12 Alice Lane')).toBeTruthy();
  });

  it('keeps public data when a signed-out visitor signs in', async () => {
    render(<QueryProvider><Addresses /></QueryProvider>);
    await waitFor(() => expect(JSON.stringify(cachedKeys())).toContain('products'));
    act(() => session().setSession('token', alice));
    expect(JSON.stringify(cachedKeys())).toContain('products');
  });
});
