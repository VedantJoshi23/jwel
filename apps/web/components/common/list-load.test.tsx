import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ListRegion, LoadNotice } from './list-load';
import { useListLoad } from '@/hooks/use-list-load';
import { ApiError } from '@/lib/api/client';

const fault = () => new ApiError('Simulated failure', 500);
/** An answer that the test gives when it chooses to. */
function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => ((resolve = yes), (reject = no)));
  return { promise, resolve, reject };
}

function List({ owner, ask }: { owner: string; ask: () => Promise<string[]> }) {
  const query = useQuery({ queryKey: ['list', owner], queryFn: ask });
  const load = useListLoad(query, owner);
  return (
    <ListRegion name="orders">
      <LoadNotice load={load} name="orders" />
      {load.phase === 'loading' && <p>Loading</p>}
      {load.phase === 'ready' && query.data?.length === 0 && <p>Empty</p>}
      {query.data?.map((row) => <p key={row}>{row}</p>)}
    </ListRegion>
  );
}

function show(ask: () => Promise<string[]>, retry: number | false = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 1 } } });
  const tree = (owner: string) => (
    <QueryClientProvider client={client}>
      <List owner={owner} ask={ask} />
      <button>Elsewhere</button>
    </QueryClientProvider>
  );
  const view = render(tree('alice'));
  return {
    user: userEvent.setup(),
    signInAs: (owner: string) => view.rerender(tree(owner)),
    refresh: () => client.refetchQueries({ queryKey: ['list'] }),
  };
}

const tryAgain = () => screen.queryByRole('button', { name: /^Try again/ });

describe('a list that may not load', () => {
  afterEach(() => {
    act(() => onlineManager.setOnline(true));
    act(() => focusManager.setFocused(undefined));
    vi.restoreAllMocks();
  });

  it.each([
    ['a fault of ours', fault(), 'This one is on us.'],
    ['no answer in time', new DOMException('slow', 'TimeoutError'), 'The shop took too long to answer.'],
    ['a connection that failed', new TypeError('Failed to fetch'), "We couldn't reach the shop. Check your internet."],
  ])('says which list failed and why: %s', async (_name, error, reason) => {
    // jsdom's DOMException is not an Error, as a browser's is.
    if (error instanceof DOMException) Object.setPrototypeOf(error, Object.assign(Object.create(Error.prototype), { name: 'TimeoutError' }));
    show(vi.fn().mockRejectedValue(error));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load your orders.");
    expect(alert).toHaveTextContent(reason);
    expect(screen.queryByText('Empty')).toBeNull();
    expect(tryAgain()).toHaveAccessibleName('Try again to load your orders');
  });

  it('keeps the message while asking again, announces a second failure, and works again', async () => {
    const second = pending<string[]>();
    const ask = vi.fn().mockRejectedValueOnce(fault()).mockReturnValueOnce(second.promise).mockResolvedValue(['Order 1']);
    const { user } = show(ask);
    const first = await screen.findByRole('alert');
    const button = tryAgain()!;
    button.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Loading')).toBeNull();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveFocus();
    // A browser drops focus from a disabled button; jsdom does not.
    expect(button).toBeEnabled();
    await user.keyboard('{Enter}');
    expect(ask).toHaveBeenCalledTimes(2);

    await act(async () => second.reject(fault()));
    // A new element, or a screen reader would not say it a second time.
    await waitFor(() => expect(screen.getByRole('alert')).not.toBe(first));
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-busy');

    await user.keyboard('{Enter}');
    expect(await screen.findByText('Order 1')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('group', { name: 'Your orders' })).toHaveFocus();
  });

  it('leaves focus alone if the customer has moved on', async () => {
    const answer = pending<string[]>();
    const { user } = show(vi.fn().mockRejectedValueOnce(fault()).mockReturnValueOnce(answer.promise));
    await screen.findByRole('alert');
    await user.click(tryAgain()!);
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    await act(async () => answer.resolve(['Order 1']));
    expect(await screen.findByText('Order 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('says the connection is lost, and loads by itself when it returns', async () => {
    onlineManager.setOnline(false);
    const answer = pending<string[]>();
    const ask = vi.fn().mockReturnValue(answer.promise);
    show(ask);
    // The region is there before its words, or they would not be announced.
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(await screen.findByText('Your connection is lost. Your orders will load when it is back.')).toBe(
      screen.getByRole('status').firstChild,
    );
    expect(tryAgain()).toBeNull();
    expect(screen.queryByText('Empty')).toBeNull();
    expect(ask).not.toHaveBeenCalled();

    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(screen.getByText('Loading')).toBeInTheDocument());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await act(async () => answer.resolve([]));
    expect(await screen.findByText('Empty')).toBeInTheDocument();
  });

  it('changes a failure to the offline message, keeping focus, and back again', async () => {
    const answer = pending<string[]>();
    show(vi.fn().mockRejectedValueOnce(fault()).mockReturnValue(answer.promise));
    await screen.findByRole('alert');
    tryAgain()!.focus();
    act(() => onlineManager.setOnline(false));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your connection is lost.'));
    expect(tryAgain()).toBeNull();
    expect(screen.getByRole('group')).toHaveFocus();

    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(tryAgain()).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await act(async () => answer.resolve(['Order 1']));
    expect(await screen.findByText('Order 1')).toBeInTheDocument();
  });

  it('keeps a list whose refresh failed, and says it may be out of date', async () => {
    const { user, refresh } = show(
      vi.fn().mockResolvedValueOnce(['Order 1']).mockRejectedValueOnce(fault()).mockResolvedValue(['Order 2']),
    );
    await screen.findByText('Order 1');
    await act(refresh);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('This may be out of date.'));
    expect(screen.getByText('Order 1')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => onlineManager.setOnline(false));
    expect(screen.getByRole('status')).toHaveTextContent('This may be out of date.');
    expect(tryAgain()).toBeNull();
    act(() => onlineManager.setOnline(true));
    await user.click(tryAgain()!);
    expect(await screen.findByText('Order 2')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
  });

  it('does not call a list old just because the connection dropped', async () => {
    const { refresh } = show(vi.fn().mockResolvedValue(['Order 1']));
    await screen.findByText('Order 1');
    act(() => onlineManager.setOnline(false));
    // Past the moment in which the region is empty anyway.
    await act(() => new Promise((done) => setTimeout(done, 200)));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    // A refresh that has to wait does make it old. Not awaited: it is waiting.
    void refresh();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('This may be out of date.'));
  });

  it('announces a second failed refresh too', async () => {
    const { user, refresh } = show(vi.fn().mockResolvedValueOnce(['Order 1']).mockRejectedValue(fault()));
    await screen.findByText('Order 1');
    await act(refresh);
    const first = await screen.findByText('This may be out of date.');
    await user.click(tryAgain()!);
    await waitFor(() => expect(screen.getByText('This may be out of date.')).not.toBe(first));
  });

  it('calls a hidden browser tab neither offline nor out of date', async () => {
    // The library also pauses a request that is due a retry in a hidden tab.
    act(() => focusManager.setFocused(false));
    const ask = vi.fn().mockRejectedValueOnce(fault()).mockResolvedValueOnce(['Order 1']).mockRejectedValue(fault());
    const { refresh } = show(ask, 1);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await act(() => new Promise((done) => setTimeout(done, 200)));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    act(() => focusManager.setFocused(true));
    await screen.findByText('Order 1');
    act(() => focusManager.setFocused(false));
    void refresh();
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('still moves focus to the list if another window was in front meanwhile', async () => {
    const answer = pending<string[]>();
    const { user } = show(vi.fn().mockRejectedValueOnce(fault()).mockReturnValueOnce(answer.promise));
    await screen.findByRole('alert');
    await user.click(tryAgain()!);
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    act(() => tryAgain()!.blur());
    await act(async () => answer.resolve(['Order 1']));
    await screen.findByText('Order 1');
    expect(screen.getByRole('group')).toHaveFocus();
  });

  it('does not take focus if the customer left the button for an empty part of the page', async () => {
    const answer = pending<string[]>();
    const { user } = show(vi.fn().mockRejectedValueOnce(fault()).mockReturnValueOnce(answer.promise));
    await screen.findByRole('alert');
    await user.click(tryAgain()!);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    act(() => tryAgain()!.blur());
    await act(async () => answer.resolve(['Order 1']));
    await screen.findByText('Order 1');
    expect(document.body).toHaveFocus();
  });

  it("shows the next person nothing of the last one's message", async () => {
    const { signInAs } = show(vi.fn().mockRejectedValueOnce(fault()).mockReturnValue(new Promise(() => {})));
    await screen.findByRole('alert');
    signInAs('bob');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Loading')).toBeInTheDocument();
  });
});
