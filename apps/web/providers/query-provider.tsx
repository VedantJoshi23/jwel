'use client';

import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/lib/auth-store';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  // The client outlives a session: signing in and out navigates without a page
  // load. So when the signed-in person changes, everything held for them goes.
  // Signing in from signed-out keeps the cache, which holds only public data.
  useEffect(
    () =>
      useAuthStore.subscribe((state, previous) => {
        if (previous.user && previous.user.id !== state.user?.id) client.clear();
      }),
    [client],
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
