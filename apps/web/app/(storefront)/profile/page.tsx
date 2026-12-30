'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ListRegion, LoadNotice } from '@/components/common/list-load';
import { accountQueryKey } from '@/lib/account-query-key';
import { useAuthStore } from '@/lib/auth-store';
import { useAuth } from '@/hooks/use-auth';
import { useListLoad, type ListLoad } from '@/hooks/use-list-load';
import { listAddresses, addAddress } from '@/lib/api/users';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FieldError } from '@/components/common/field-error';
import { addressSchema, emptyAddress, type AddressFormValues } from '@/lib/validation/address';
import { getOrders } from '@/lib/api/orders';
import { getReturns } from '@/lib/api/returns';
import { RequestReturnForm } from '@/components/profile/request-return-form';
import { Badge } from '@/components/ui/badge';
import { formatMinorUnits } from '@/lib/money';
import { brand } from '@/lib/brand';
import { ApiError } from '@/lib/api/client';
import type { CustomerReturn, ReturnStatus } from '@/lib/api/types';

export default function ProfilePage() {
  const { token, user, isAuthenticated, logout } = useAuth();

  if (!isAuthenticated || !token) {
    return (
      <div className="px-6 py-16 text-center lg:px-8">
        <p className="text-ink-secondary">You need to log in to view your account.</p>
        <Button asChild className="mt-5">
          <Link href="/login?next=/profile">Log in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="px-6 py-10 lg:px-8">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="font-display text-4xl font-bold">My account</h1>
        {/* `ghost` has no border and reads as plain text until hovered —
            exactly the "just text" complaint. `secondary`'s pill outline plus
            an icon reads as a control on first glance, not on discovery. */}
        <Button variant="secondary" size="s" onClick={logout}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Log out
        </Button>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="returns">Returns</TabsTrigger>
          <TabsTrigger value="addresses">Addresses</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <p className="font-medium">{user?.name ?? user?.email}</p>
          <p className="text-sm text-ink-secondary">{user?.email}</p>
        </TabsContent>

        <TabsContent value="orders">
          <OrdersTab token={token} />
        </TabsContent>

        <TabsContent value="returns">
          <ReturnsTab token={token} />
        </TabsContent>

        <TabsContent value="addresses">
          <AddressesTab token={token} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * The FAQ has told customers to "start a return from your order history" since
 * the page was written, and until now order history had no such control — the
 * API existed and nothing reached it (KC-117). This is that control.
 *
 * Returns are per **order item**, not per order, because that is how
 * `DOM-RETURNS` models them: each item may have at most one request, ever.
 */
function OrdersTab({ token }: { token: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: accountQueryKey(user?.id, 'orders'), queryFn: () => getOrders(token) });
  const load = useListLoad(query, user?.id);
  const { data } = query;
  const returnsKey = accountQueryKey(user?.id, 'returns');
  const returns = useQuery({ queryKey: returnsKey, queryFn: () => getReturns(token) });
  const returnsLoad = useListLoad(returns, user?.id);

  // Which items already have a request. Read from the returns list rather than
  // from the order, because the customer order endpoint does not carry return
  // state and the returns list is loaded for the Returns tab anyway.
  const requested = new Map((returns.data ?? []).map((r) => [r.orderItem.id, r]));

  // The server has accepted this request, so it shows from now on even if the
  // refresh fails. `setState`, because `setQueryData` would also clear a failed
  // refresh and call an old list fresh. If no list is held any more (signed
  // out meanwhile), one entry must not pass for the whole list.
  const [justRequested, setJustRequested] = useState<string | null>(null);
  function showRequested(created: CustomerReturn) {
    const cached = queryClient.getQueryCache().find<CustomerReturn[]>({ queryKey: returnsKey, exact: true });
    if (!cached?.state.data) return;
    setJustRequested(created.orderItem.id);
    cached.setState({ data: [created, ...cached.state.data.filter((r) => r.id !== created.id)] });
    void returns.refetch();
  }

  return (
    <ListRegion name="orders">
      <LoadNotice load={load} name="orders" />
      <LoadNotice
        load={returnsLoad}
        name="returns"
        failed="We couldn't check your returns, so you can't request one right now."
        offline="Your connection is lost, so you can't request a return right now. We'll check your returns when it is back."
        outOfDate="Your returns may be out of date."
        hidden={!data?.items.some((order) => order.status === 'DELIVERED')}
      />
      {load.phase === 'loading' && <p className="text-ink-secondary">Loading orders…</p>}
      {data?.items.length === 0 && <p className="text-ink-secondary">You have no orders yet.</p>}
      {data && data.items.length > 0 && (
        <ul className="divide-y divide-border">
          {data.items.map((order) => (
            <li key={order.id} className="py-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-mono text-sm">{order.id}</p>
                  <p className="text-sm text-ink-secondary">{order.status}</p>
                </div>
                <p className="font-medium">{formatMinorUnits(order.totalMinorUnits)}</p>
              </div>

              {/*
                Only delivered orders can be returned (DOM-RETURNS Invariant 1), so
                offering the control anywhere else would be a surface promising
                something the API will refuse.
              */}
              {order.status === 'DELIVERED' && (
                <ul className="mt-3 space-y-3 border-t border-border pt-3">
                  {order.items.map((item) => {
                    const existing = requested.get(item.id);
                    return (
                      <li key={item.id} className="text-sm">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-secondary">
                            {item.productNameSnapshot}
                            {item.quantity > 1 && <span className="text-ink-muted"> ×{item.quantity}</span>}
                          </span>
                          {existing ? (
                            <ReturnState status={existing.status} takesFocus={justRequested === item.id} />
                          ) : (
                            <ReturnControl
                              phase={returnsLoad.phase}
                              token={token}
                              item={item}
                              onRequested={showRequested}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </ListRegion>
  );
}

/**
 * Takes the place of the control. When that happens because a request was just
 * accepted, focus moves here, or it would be lost with the control
 * (`STD-ACCESSIBILITY` rule 3).
 */
function ReturnState({ status, takesFocus }: { status: ReturnStatus; takesFocus: boolean }) {
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (takesFocus) text.current?.focus();
  }, [takesFocus]);
  return (
    <span ref={text} tabIndex={-1} className="text-xs text-ink-muted">
      Return {status.toLowerCase().replace(/_/g, ' ')}
    </span>
  );
}

/**
 * Offered only once the returns list is known. Before that we can't tell
 * whether this item already has a request, and each may have one, ever. When
 * the list can't be read, the notice above the orders says why this is missing.
 */
function ReturnControl({
  phase,
  ...form
}: { phase: ListLoad['phase'] } & React.ComponentProps<typeof RequestReturnForm>) {
  if (phase === 'ready') return <RequestReturnForm {...form} />;
  if (phase === 'loading') return <span className="text-xs text-ink-muted">Checking returns…</span>;
  return null;
}

const RETURN_STATUS_TONE: Record<ReturnStatus, 'default' | 'success' | 'warning' | 'error'> = {
  REQUESTED: 'default',
  APPROVED: 'warning',
  REJECTED: 'error',
  REFUND_PROCESSING: 'warning',
  REFUNDED: 'success',
};

/**
 * Status only — `DOM-RETURNS` §4 permits request and status, nothing else.
 *
 * In particular there is **no cancel control**, by Invariant 6: a customer may
 * not withdraw a request or re-request after a rejection, and exceptions are
 * handled out of band by email or WhatsApp. That is why a rejected return says
 * to contact us rather than offering a button.
 */
function ReturnsTab({ token }: { token: string }) {
  const { user } = useAuth();
  const query = useQuery({ queryKey: accountQueryKey(user?.id, 'returns'), queryFn: () => getReturns(token) });
  const load = useListLoad(query, user?.id);
  const { data } = query;

  return (
    <ListRegion name="returns">
      <LoadNotice load={load} name="returns" />
      {load.phase === 'loading' && <p className="text-ink-secondary">Loading returns…</p>}
      {data?.length === 0 && (
        <p className="text-ink-secondary">
          You have no returns. You can start one from a delivered order in your Orders tab.
        </p>
      )}
      {data && data.length > 0 && (
        <ul className="divide-y divide-border">
          {data.map((request: CustomerReturn) => (
            <li key={request.id} className="py-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium">{request.orderItem.productNameSnapshot}</p>
                  <p className="text-sm text-ink-secondary">
                    Requested {new Date(request.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right">
                  {/* Text, not colour alone — STD-ACCESSIBILITY rule 6. */}
                  <Badge variant={RETURN_STATUS_TONE[request.status]}>
                    {request.status.replace(/_/g, ' ')}
                  </Badge>
                  {request.refundAmountMinorUnits !== null && (
                    <p className="mt-1 text-sm font-medium">
                      {formatMinorUnits(request.refundAmountMinorUnits)} refunded
                    </p>
                  )}
                </div>
              </div>
              {/*
                Invariant 6 sends exceptions out of band, so this has to name a
                real way to reach someone — which it now can.
              */}
              {request.status === 'REJECTED' && (
                <p className="mt-2 text-sm text-ink-secondary">
                  This request was not approved. Write to{' '}
                  <a href={`mailto:${brand.contact.email}`} className="underline">
                    {brand.contact.email}
                  </a>{' '}
                  if you would like us to look at it again.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </ListRegion>
  );
}

const PROFILE_ADDRESS_FIELDS = [
  { name: 'line1', label: 'Address', autoComplete: 'address-line1' },
  { name: 'city', label: 'City', autoComplete: 'address-level2' },
  { name: 'state', label: 'State', autoComplete: 'address-level1' },
  { name: 'pincode', label: 'Pincode', autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 6 },
] as const;

function AddressesTab({ token }: { token: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const addressesKey = accountQueryKey(user?.id, 'addresses');
  const query = useQuery({
    queryKey: addressesKey,
    queryFn: () => listAddresses(token),
  });
  const load = useListLoad(query, user?.id);
  const { data, refetch } = query;
  // Same schema as checkout, because a saved address is copied into an order
  // there. The API used to accept any 4–10 characters here and a stricter rule
  // at checkout, so an address could be saved and then refused at payment.
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AddressFormValues>({ resolver: zodResolver(addressSchema), defaultValues: emptyAddress });

  async function onValid(values: AddressFormValues) {
    // Someone else may have signed in by the time the server answers. What
    // happened to this person's address is not for them to read.
    const stillSignedIn = () => useAuthStore.getState().user?.id === user?.id;
    try {
      await addAddress(token, {
        line1: values.line1,
        city: values.city,
        state: values.state,
        pincode: values.pincode,
        line2: null,
        country: 'IN',
        isDefault: false,
        label: null,
      });
      if (!stillSignedIn()) return;
      // Confirmed as soon as the server accepts it, without waiting for the
      // list: a refresh that fails afterwards must not hide a save that worked.
      // The list says for itself when it may be out of date.
      reset(emptyAddress);
      toast.success('Address saved');
      // A request sent before the save would answer without the new address,
      // and `refetch` alone would settle for it while no list is held yet.
      await queryClient.cancelQueries({ queryKey: addressesKey, exact: true });
      void refetch();
    } catch (err) {
      if (!stillSignedIn()) return;
      // Previously had no catch at all — a failed save left the form as-is
      // with no error shown, which reads exactly like a successful save that
      // silently didn't persist.
      toast.error(err instanceof ApiError ? err.message : 'Could not save this address. Please try again.');
    }
  }

  return (
    <div className="space-y-6">
      <ListRegion name="saved addresses">
        <LoadNotice load={load} name="saved addresses" />
        {load.phase === 'loading' && <p className="text-ink-secondary">Loading addresses…</p>}
        {data?.length === 0 && (
          <p className="text-ink-secondary">You have no saved addresses yet.</p>
        )}
        {data && data.length > 0 && (
          <ul className="space-y-3">
            {data.map((address) => (
              <li key={address.id} className="material-card rounded-m border border-border p-4 text-sm">
                {address.line1}, {address.city}, {address.state} {address.pincode}
              </li>
            ))}
          </ul>
        )}
      </ListRegion>

      {/* Visible labels: these fields used to have placeholders only, which
          disappear as soon as someone starts typing (STD-ACCESSIBILITY). */}
      <form onSubmit={handleSubmit(onValid)} noValidate className="grid max-w-sm gap-3">
        <p className="font-medium">Add a new address</p>
        {PROFILE_ADDRESS_FIELDS.map((field) => {
          const id = `profile-address-${field.name}`;
          const error = errors[field.name]?.message;
          return (
            <div key={field.name}>
              <label htmlFor={id} className="mb-1 block text-sm text-ink-primary">
                {field.label}
              </label>
              <Input
                id={id}
                autoComplete={field.autoComplete}
                inputMode={'inputMode' in field ? field.inputMode : undefined}
                maxLength={'maxLength' in field ? field.maxLength : undefined}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                {...register(field.name)}
              />
              <FieldError id={`${id}-error`} message={error} />
            </div>
          );
        })}
        <Button type="submit" variant="secondary" loading={isSubmitting}>
          Save address
        </Button>
      </form>
    </div>
  );
}
