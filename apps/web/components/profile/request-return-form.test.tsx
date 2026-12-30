import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RequestReturnForm } from './request-return-form';
import { createReturn } from '@/lib/api/returns';
import { ApiError } from '@/lib/api/client';
import type { OrderItem } from '@/lib/api/types';

vi.mock('@/lib/api/returns', () => ({ createReturn: vi.fn() }));

const create = vi.mocked(createReturn);

const item: OrderItem = {
  id: 'oi-1',
  variantId: 'v-1',
  productNameSnapshot: 'Diamond Halo Ring',
  quantity: 1,
  unitPriceMinorUnits: 250000,
};

describe('RequestReturnForm', () => {
  beforeEach(() => {
    create.mockReset();
    create.mockResolvedValue({} as never);
  });
  afterEach(() => vi.clearAllMocks());

  function open() {
    const onRequested = vi.fn();
    render(<RequestReturnForm token="t" item={item} onRequested={onRequested} />);
    fireEvent.click(screen.getByRole('button', { name: 'Request a return' }));
    return onRequested;
  }

  it('starts collapsed, so a delivered order is not a wall of forms', () => {
    render(<RequestReturnForm token="t" item={item} onRequested={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Request a return' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Why are you returning/)).not.toBeInTheDocument();
  });

  it('submits the item, the reason and the notes', async () => {
    const onRequested = open();
    fireEvent.change(screen.getByLabelText(/Why are you returning/), {
      target: { value: 'DAMAGED' },
    });
    fireEvent.change(screen.getByLabelText(/Anything else/), {
      target: { value: 'Clasp was bent' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request return' }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('t', {
        orderItemId: 'oi-1',
        reason: 'DAMAGED',
        notes: 'Clasp was bent',
      }),
    );
    await waitFor(() => expect(onRequested).toHaveBeenCalled());
  });

  it('omits empty notes rather than sending an empty string', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Request return' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('t', {
        orderItemId: 'oi-1',
        reason: 'SIZE_ISSUE',
        notes: undefined,
      }),
    );
  });

  it("shows the API's own refusal, not a generic message", async () => {
    // The API is the only thing that knows *why* — most often that the return
    // window has closed, and it names the date.
    create.mockRejectedValue(
      new ApiError('The 10-day return window for this order closed on 2026-08-01.', 400),
    );
    const onRequested = open();
    fireEvent.click(screen.getByRole('button', { name: 'Request return' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/closed on 2026-08-01/);
    expect(onRequested).not.toHaveBeenCalled();
  });

  it('keeps the form open after a refusal, so the shopper can read it', async () => {
    create.mockRejectedValue(new ApiError('Nope', 400));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Request return' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText(/Why are you returning/)).toBeInTheDocument();
  });

  /**
   * DOM-RETURNS Invariant 6 — a customer may not cancel a pending request, and
   * may not re-request after a rejection. The domain spec calls a cancel button
   * "the natural thing for a frontend developer to add", which is what this
   * test exists to catch.
   */
  it('offers no way to cancel a request', () => {
    open();
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.textContent?.toLowerCase() ?? '');
    expect(labels.some((l) => l.includes('cancel'))).toBe(false);
    expect(labels.some((l) => l.includes('withdraw'))).toBe(false);
    // "Not now" closes the form before anything is submitted — it is not a
    // cancellation, and there is nothing yet to cancel.
    expect(labels).toContain('not now');
  });

  describe('from the keyboard (STD-ACCESSIBILITY rule 3)', () => {
    async function openByKeyboard() {
      const user = userEvent.setup();
      const onRequested = vi.fn();
      render(<RequestReturnForm token="t" item={item} onRequested={onRequested} />);
      await user.tab();
      await user.keyboard('{Enter}');
      return { user, onRequested };
    }
    const control = () => screen.getByRole('button', { name: 'Request a return' });

    it('opens a named dialog, on its first question', async () => {
      await openByKeyboard();
      const dialog = screen.getByRole('dialog', { name: 'Request a return' });
      expect(dialog).toHaveAccessibleDescription('Diamond Halo Ring');
      expect(screen.getByLabelText(/Why are you returning/)).toHaveFocus();
    });

    it.each(['Not now', 'Close this form', 'Escape'])('returns focus to the control after %s', async (way) => {
      const { user } = await openByKeyboard();
      if (way === 'Escape') await user.keyboard('{Escape}');
      else await user.click(screen.getByRole('button', { name: way }));
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(control()).toHaveFocus());
      expect(create).not.toHaveBeenCalled();
    });

    it('keeps focus, stays open and sends once while the request is on its way', async () => {
      let refuse!: (error: Error) => void;
      create.mockReturnValue(new Promise((_, no) => (refuse = no)));
      const { user } = await openByKeyboard();
      const send = screen.getByRole('button', { name: 'Request return' });
      send.focus();
      await user.keyboard('{Enter}');
      expect(send).toHaveAttribute('aria-disabled', 'true');
      await user.keyboard('{Enter}');
      await user.keyboard('{Escape}');
      expect(create).toHaveBeenCalledTimes(1);
      expect(send).toHaveFocus();

      await act(async () => refuse(new ApiError('Nope', 400)));
      expect(screen.getByRole('alert')).toHaveTextContent('Nope');
      expect(send).toHaveFocus();
      expect(send).not.toHaveAttribute('aria-disabled');
    });

    it('does not show an old refusal when opened again', async () => {
      create.mockRejectedValue(new ApiError('Nope', 400));
      const { user } = await openByKeyboard();
      await user.click(screen.getByRole('button', { name: 'Request return' }));
      await screen.findByRole('alert');
      await user.keyboard('{Escape}');
      await user.click(control());
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
