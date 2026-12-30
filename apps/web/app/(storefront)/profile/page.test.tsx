import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import ProfilePage from './page';
import { accountQueryKey } from '@/lib/account-query-key';
import { useAuthStore } from '@/lib/auth-store';
import { getOrders } from '@/lib/api/orders';
import { createReturn, getReturns } from '@/lib/api/returns';
import { listAddresses, addAddress } from '@/lib/api/users';
import { ApiError } from '@/lib/api/client';
import type { CustomerReturn, Order } from '@/lib/api/types';

vi.mock('@/lib/api/orders', () => ({ getOrders: vi.fn() }));
vi.mock('@/lib/api/returns', () => ({ getReturns: vi.fn(), createReturn: vi.fn() }));
vi.mock('@/lib/api/users', () => ({
  getProfile: vi.fn().mockResolvedValue({}),
  listAddresses: vi.fn(),
  addAddress: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const orders = vi.mocked(getOrders);
const returns = vi.mocked(getReturns);
const addAddressMock = vi.mocked(addAddress);
const toastSuccess = vi.mocked(toast.success);
const toastError = vi.mocked(toast.error);

function makeOrder(over: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    status: 'DELIVERED',
    subtotalMinorUnits: 250000,
    discountMinorUnits: 0,
    shippingMinorUnits: 0,
    totalMinorUnits: 250000,
    createdAt: '2026-08-01T00:00:00Z',
    items: [
      {
        id: 'oi-1',
        variantId: 'v-1',
        productNameSnapshot: 'Diamond Halo Ring',
        quantity: 1,
        unitPriceMinorUnits: 250000,
      },
    ],
    ...over,
  } as Order;
}

function makeReturn(over: Partial<CustomerReturn> = {}): CustomerReturn {
  return {
    id: 'r-1',
    reason: 'DAMAGED',
    notes: null,
    status: 'REQUESTED',
    refundAmountMinorUnits: null,
    createdAt: '2026-08-02T00:00:00Z',
    orderItem: {
      id: 'oi-1',
      orderId: 'order-1',
      productNameSnapshot: 'Diamond Halo Ring',
      quantity: 1,
      unitPriceMinorUnits: 250000,
    },
    ...over,
  } as CustomerReturn;
}

let client: QueryClient;
function renderPage() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProfilePage />
    </QueryClientProvider>,
  );
  // Radix tabs respond to pointer events, not a bare click — `fireEvent.click`
  // leaves the panel unmounted and every assertion below fails for the wrong
  // reason.
  return userEvent.setup();
}

async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('tab', { name }));
}

describe('ProfilePage — returns', () => {
  beforeEach(() => {
    orders.mockReset();
    returns.mockReset();
    addAddressMock.mockReset();
    toastSuccess.mockClear();
    toastError.mockClear();
    vi.mocked(listAddresses).mockResolvedValue([] as never);
    orders.mockResolvedValue({ items: [makeOrder()], page: 1, pageSize: 10, total: 1 } as never);
    returns.mockResolvedValue([] as never);
    useAuthStore.getState().setSession('token-1', {
      id: 'u1',
      email: 'customer@example.com',
      name: null,
      role: 'CUSTOMER',
    });
  });
  afterEach(() => useAuthStore.getState().logout());

  it('shows a proper button for logging out, not bare text', () => {
    renderPage();
    // A `variant="ghost"` button with no icon and no border reads as plain
    // text until hovered — this asserts the fix, not just that a click
    // handler exists.
    const button = screen.getByRole('button', { name: 'Log out' });
    expect(button.querySelector('svg')).toBeInTheDocument();
  });

  it('offers a return on a delivered order', async () => {
    const user = renderPage();
    await openTab(user, 'Orders');
    expect(await screen.findByRole('button', { name: 'Request a return' })).toBeInTheDocument();
  });

  it('does not offer a return on an order that has not been delivered', async () => {
    // DOM-RETURNS Invariant 1. Offering it here would be a surface promising
    // something the API will refuse.
    orders.mockResolvedValue({
      items: [makeOrder({ status: 'SHIPPED' })],
      page: 1,
      pageSize: 10,
      total: 1,
    } as never);

    const user = renderPage();
    await openTab(user, 'Orders');
    await screen.findByText('order-1');
    expect(screen.queryByRole('button', { name: 'Request a return' })).not.toBeInTheDocument();
  });

  it('shows the existing request instead of offering a second one', async () => {
    // Invariant 2: each order item may have at most one request, ever.
    returns.mockResolvedValue([makeReturn()] as never);

    const user = renderPage();
    await openTab(user, 'Orders');

    expect(await screen.findByText(/Return requested/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request a return' })).not.toBeInTheDocument();
  });

  describe('the Returns tab', () => {
    it('says where to start one when there are none', async () => {
      const user = renderPage();
      await openTab(user, 'Returns');
      expect(await screen.findByText(/You have no returns/)).toBeInTheDocument();
    });

    it('lists a request with its status and product', async () => {
      returns.mockResolvedValue([makeReturn({ status: 'REFUND_PROCESSING' })] as never);
      const user = renderPage();
      await openTab(user, 'Returns');

      expect(await screen.findByText('REFUND PROCESSING')).toBeInTheDocument();
      expect(screen.getAllByText('Diamond Halo Ring').length).toBeGreaterThan(0);
    });

    it('shows the refunded amount once money has moved', async () => {
      returns.mockResolvedValue([
        makeReturn({ status: 'REFUNDED', refundAmountMinorUnits: 250000 }),
      ] as never);
      const user = renderPage();
      await openTab(user, 'Returns');
      expect(await screen.findByText(/refunded/)).toBeInTheDocument();
    });

    it('points a rejected request out of band, and offers no re-request', async () => {
      // Invariant 6: no re-request path exists, by decision.
      returns.mockResolvedValue([makeReturn({ status: 'REJECTED' })] as never);
      const user = renderPage();
      await openTab(user, 'Returns');

      expect(await screen.findByText(/if you would like us to look at it again/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /again|re-?request|cancel/i })).not.toBeInTheDocument();
    });
  });

  describe('when returns are not known (FEAT-ACCOUNT-LOAD-STATES)', () => {
    const fault = () => new ApiError('Simulated failure', 500);
    const requestButton = () => screen.queryByRole('button', { name: 'Request a return' });
    afterEach(() => act(() => onlineManager.setOnline(true)));

    it('says it is checking, and offers no return meanwhile', async () => {
      returns.mockReturnValue(new Promise(() => {}));
      await openTab(renderPage(), 'Orders');
      expect(await screen.findByText('Checking returns…')).toBeInTheDocument();
      expect(requestButton()).toBeNull();
    });

    it('says once why a return cannot be requested, and offers it after trying again', async () => {
      orders.mockResolvedValue({
        items: [makeOrder(), makeOrder({ id: 'order-2' })], page: 1, pageSize: 10, total: 2,
      } as never);
      returns.mockRejectedValueOnce(fault());
      const user = renderPage();
      await openTab(user, 'Orders');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "We couldn't check your returns, so you can't request one right now.",
      );
      expect(screen.getByText('order-1')).toBeInTheDocument();
      expect(requestButton()).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Try again to load your returns' }));
      expect(await screen.findAllByRole('button', { name: 'Request a return' })).toHaveLength(2);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says nothing about returns when no order has been delivered', async () => {
      orders.mockResolvedValue({ items: [makeOrder({ status: 'SHIPPED' })], page: 1, pageSize: 10, total: 1 } as never);
      returns.mockRejectedValue(fault());
      await openTab(renderPage(), 'Orders');
      expect(await screen.findByText('order-1')).toBeInTheDocument();
      await waitFor(() => expect(returns).toHaveBeenCalled());
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('offers no return while the connection is lost, and says why', async () => {
      returns.mockRejectedValue(fault());
      await openTab(renderPage(), 'Orders');
      await screen.findByRole('alert');
      act(() => onlineManager.setOnline(false));
      expect(await screen.findByText(
        "Your connection is lost, so you can't request a return right now. We'll check your returns when it is back.",
      )).toBeInTheDocument();
      expect(requestButton()).toBeNull();
      expect(screen.getByText('order-1')).toBeInTheDocument();
    });

    describe('when the reply to a request meets another one', () => {
      let accept: (created: CustomerReturn) => void;
      async function submit() {
        vi.mocked(createReturn).mockReturnValue(new Promise((yes) => (accept = yes)));
        const user = renderPage();
        await openTab(user, 'Orders');
        await user.click(await screen.findByRole('button', { name: 'Request a return' }));
        await user.click(screen.getByRole('button', { name: 'Request return' }));
        return user;
      }
      const refresh = () => void client.refetchQueries({ queryKey: accountQueryKey('u1', 'returns') });

      it('ignores the late answer of an older refresh', async () => {
        let answerOld!: (list: never) => void;
        returns.mockResolvedValueOnce([] as never)
          .mockReturnValueOnce(new Promise((yes) => (answerOld = yes)))
          .mockReturnValue(new Promise(() => {}));
        await submit();
        refresh();
        await waitFor(() => expect(returns).toHaveBeenCalledTimes(2));
        await act(async () => accept(makeReturn()));
        expect(await screen.findByText('Return requested')).toBeInTheDocument();
        expect(returns).toHaveBeenCalledTimes(3);
        await act(async () => answerOld([] as never));
        expect(screen.getByText('Return requested')).toBeInTheDocument();
      });

      it('shows it once if a refresh has already brought it', async () => {
        returns.mockResolvedValueOnce([] as never).mockResolvedValueOnce([makeReturn()] as never)
          .mockReturnValue(new Promise(() => {}));
        const user = await submit();
        refresh();
        await screen.findByText('Return requested');
        await act(async () => accept(makeReturn()));
        await openTab(user, 'Returns');
        expect(await screen.findAllByText('REQUESTED')).toHaveLength(1);
      });

      it('does nothing once the list is no longer held', async () => {
        await submit();
        client.clear();
        returns.mockClear();
        await act(async () => accept(makeReturn()));
        expect(returns).not.toHaveBeenCalled();
        expect(client.getQueryData(accountQueryKey('u1', 'returns'))).toBeUndefined();
      });
    });

    it('never says there are no orders or returns when they could not load', async () => {
      orders.mockRejectedValue(fault());
      returns.mockRejectedValue(fault());
      const user = renderPage();
      await openTab(user, 'Orders');
      expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your orders.");
      expect(screen.queryByText(/no orders yet/)).toBeNull();
      await openTab(user, 'Returns');
      expect(await screen.findByText("We couldn't load your returns.")).toBeInTheDocument();
      expect(screen.queryByText(/You have no returns/)).toBeNull();
    });

    it('shows an accepted request on both tabs even if the refresh then fails', async () => {
      returns.mockResolvedValueOnce([] as never).mockRejectedValue(fault());
      vi.mocked(createReturn).mockResolvedValue(makeReturn());
      const user = renderPage();
      await openTab(user, 'Orders');
      await user.click(await screen.findByRole('button', { name: 'Request a return' }));
      await user.click(screen.getByRole('button', { name: 'Request return' }));

      expect(await screen.findByText('Return requested')).toBeInTheDocument();
      expect(await screen.findByText('Your returns may be out of date.')).toBeInTheDocument();
      expect(screen.getByText('Return requested')).toBeInTheDocument();
      await openTab(user, 'Returns');
      expect(await screen.findByText('REQUESTED')).toBeInTheDocument();
      expect(screen.queryByText(/You have no returns/)).toBeNull();
    });

    it('keeps an old list marked as old when a request is added, and shows it once', async () => {
      const other = makeReturn({ id: 'r-0', orderItem: { ...makeReturn().orderItem, id: 'oi-9' } });
      returns.mockResolvedValueOnce([other] as never).mockRejectedValueOnce(fault());
      returns.mockReturnValue(new Promise(() => {}));
      vi.mocked(createReturn).mockResolvedValue(makeReturn());
      const user = renderPage();
      await openTab(user, 'Orders');
      await screen.findByRole('button', { name: 'Request a return' });
      await openTab(user, 'Returns');
      await openTab(user, 'Orders');
      expect(await screen.findByText('Your returns may be out of date.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Request a return' }));
      await user.click(screen.getByRole('button', { name: 'Request return' }));
      expect(await screen.findByText('Return requested')).toBeInTheDocument();
      expect(screen.getByText('Your returns may be out of date.')).toBeInTheDocument();
      await openTab(user, 'Returns');
      expect(await screen.findAllByText('REQUESTED')).toHaveLength(2);
    });
  });

  describe('the Addresses tab', () => {
    async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
      await openTab(user, 'Addresses');
      await user.type(await screen.findByLabelText('Address'), '221B Baker Street');
      await user.type(screen.getByLabelText('City'), 'Mumbai');
      await user.type(screen.getByLabelText('State'), 'Maharashtra');
      await user.type(screen.getByLabelText('Pincode'), '400001');
      await user.click(screen.getByRole('button', { name: 'Save address' }));
    }

    it('confirms a successful save with a toast — previously there was no catch block at all, so a failed save and a successful one looked identical', async () => {
      addAddressMock.mockResolvedValue({} as never);
      const user = renderPage();
      await fillAndSubmit(user);

      await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Address saved'));
      expect(toastError).not.toHaveBeenCalled();
    });

    it('surfaces a failed save instead of silently discarding it', async () => {
      addAddressMock.mockRejectedValue(new ApiError('Pincode is invalid', 422));
      const user = renderPage();
      await fillAndSubmit(user);

      await waitFor(() => expect(toastError).toHaveBeenCalledWith('Pincode is invalid'));
      expect(toastSuccess).not.toHaveBeenCalled();
    });

    it('reloads the list so a saved address is actually visible, not just assumed', async () => {
      addAddressMock.mockResolvedValue({} as never);
      vi.mocked(listAddresses)
        .mockResolvedValueOnce([] as never)
        .mockResolvedValue([
          { id: 'a1', line1: '221B Baker Street', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        ] as never);
      const user = renderPage();
      await fillAndSubmit(user);

      expect(await screen.findByText(/221B Baker Street/)).toBeInTheDocument();
    });

    it('says when there are none, but only once the server has said so', async () => {
      const user = renderPage();
      await openTab(user, 'Addresses');
      expect(await screen.findByText('You have no saved addresses yet.')).toBeInTheDocument();
    });

    it('still saves an address when the list could not load, and confirms it at once', async () => {
      vi.mocked(listAddresses).mockRejectedValue(new ApiError('Simulated failure', 500));
      addAddressMock.mockResolvedValue({} as never);
      const user = renderPage();
      await openTab(user, 'Addresses');
      expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your saved addresses.");
      expect(screen.queryByText(/no saved addresses/)).toBeNull();

      vi.mocked(listAddresses).mockReturnValue(new Promise(() => {}));
      await fillAndSubmit(user);
      await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Address saved'));
      expect(toastError).not.toHaveBeenCalled();
    });

    it('does not trust a list asked for before the save', async () => {
      let answerOld!: (list: never) => void;
      vi.mocked(listAddresses)
        .mockReturnValueOnce(new Promise((yes) => (answerOld = yes)))
        .mockResolvedValue([
          { id: 'a1', line1: '221B Baker Street', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        ] as never);
      addAddressMock.mockResolvedValue({} as never);
      const user = renderPage();
      await fillAndSubmit(user);
      await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
      await act(async () => answerOld([] as never));
      expect(await screen.findByText(/221B Baker Street/)).toBeInTheDocument();
      expect(screen.queryByText(/no saved addresses/)).toBeNull();
    });

    it.each(['accepted', 'refused'])('tells the next person nothing about a save that was %s', async (outcome) => {
      let settle!: () => void;
      addAddressMock.mockReturnValue(
        new Promise((yes, no) => {
          settle = () => (outcome === 'accepted' ? yes({} as never) : no(new ApiError('Pincode is invalid', 422)));
        }),
      );
      const user = renderPage();
      await fillAndSubmit(user);
      await waitFor(() => expect(addAddressMock).toHaveBeenCalled());
      act(() => useAuthStore.getState().logout());
      act(() =>
        useAuthStore.getState().setSession('token-2', { id: 'u2', email: 'b@example.com', name: null, role: 'CUSTOMER' }),
      );
      vi.mocked(listAddresses).mockClear();
      await act(async () => settle());
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
      expect(listAddresses).not.toHaveBeenCalledWith('token-1');
    });

    it('labels every field — they used to be placeholder-only, which vanish once typing starts', async () => {
      const user = renderPage();
      await openTab(user, 'Addresses');

      for (const label of ['Address', 'City', 'State', 'Pincode']) {
        expect(await screen.findByLabelText(label)).toBeInTheDocument();
      }
    });

    it('refuses a pincode the API would now reject, and says so beside the field', async () => {
      // The API used to accept any 4–10 characters here but stricter rules at
      // checkout, so an address could be saved and then refused at payment.
      const user = renderPage();
      await openTab(user, 'Addresses');
      await user.type(await screen.findByLabelText('Address'), '221B Baker Street');
      await user.type(screen.getByLabelText('City'), 'Mumbai');
      await user.type(screen.getByLabelText('State'), 'Maharashtra');
      await user.type(screen.getByLabelText('Pincode'), 'ABCD');
      await user.click(screen.getByRole('button', { name: 'Save address' }));

      expect(await screen.findByText('Enter a valid 6-digit pincode.')).toBeInTheDocument();
      expect(screen.getByLabelText('Pincode')).toHaveAttribute('aria-invalid', 'true');
      expect(addAddressMock).not.toHaveBeenCalled();
    });

    it('clears the form after a successful save', async () => {
      addAddressMock.mockResolvedValue({} as never);
      const user = renderPage();
      await fillAndSubmit(user);

      await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
      expect(screen.getByLabelText('Address')).toHaveValue('');
    });
  });
});
