'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCart } from '@/hooks/use-cart';
import { accountQueryKey } from '@/lib/account-query-key';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createOrder } from '@/lib/api/orders';
import { verifyPayment } from '@/lib/api/payments';
import { validateCoupon } from '@/lib/api/coupons';
import { listAddresses } from '@/lib/api/users';
import {
  RazorpayCheckoutError,
  loadRazorpayCheckout,
  openRazorpayCheckout,
} from '@/lib/razorpay-checkout';
import { ApiError } from '@/lib/api/client';
import { formatMinorUnits } from '@/lib/money';
import { brand } from '@/lib/brand';
import { getProductStockImage } from '@/lib/jewellery-images';
import type { Address } from '@/lib/api/types';
import { FieldError } from '@/components/common/field-error';
import { addressSchema, emptyAddress, type AddressFormValues } from '@/lib/validation/address';

type ShippingAddressPayload = Parameters<typeof createOrder>[1]['shippingAddress'];

// `autoComplete` tokens let a phone fill the whole address in one tap. The
// pincode was labelled "Zip Code" in a store that ships only within India,
// while the header and product page call the same field "Pincode".
const NEW_ADDRESS_FIELDS = [
  { name: 'line1', label: 'Address', autoComplete: 'address-line1' },
  { name: 'city', label: 'City', autoComplete: 'address-level2' },
  { name: 'state', label: 'State', autoComplete: 'address-level1' },
  { name: 'pincode', label: 'Pincode', autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 6 },
] as const;

// Controls the static "payments are mocked" hint shown under the submit button
// on a local dev build, and nothing else. Whether payments are ACTUALLY
// simulated is decided by the server and reported per-order on
// `checkout.simulated` — a production build serving a PAYMENTS_MODE=simulated
// deployment sees this as false while payments really are mocked, which is
// precisely why the submit path must not branch on it.
const IS_DEV_MODE = process.env.NODE_ENV !== 'production';

export default function CheckoutPage() {
  const router = useRouter();
  const { lines, subtotalMinorUnits, clear } = useCart();
  const { token, user, isAuthenticated } = useAuth();

  // Only the new-address fields live in react-hook-form (ADR-0025). Choosing a
  // saved address and placing the order stay exactly as they were: this page
  // is the payment path, and the smallest change to it is the safest one.
  const addressForm = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: emptyAddress,
  });
  const addressErrors = addressForm.formState.errors;
  const [couponCode, setCouponCode] = useState('');
  const [discountMinorUnits, setDiscountMinorUnits] = useState(0);
  const [couponMessage, setCouponMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Saved addresses let a returning customer skip retyping one at checkout —
  // the whole point of having saved them in the first place. 'new' is a
  // sentinel, not an id, so the blank form (below) stays the only path for a
  // first-time or address-less shopper without a separate code path.
  const { data: savedAddresses } = useQuery({
    queryKey: accountQueryKey(user?.id, 'addresses'),
    queryFn: () => listAddresses(token!),
    enabled: !!token,
  });
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');

  useEffect(() => {
    if (!savedAddresses || savedAddresses.length === 0) return;
    setSelectedAddressId((current) => {
      if (current !== 'new') return current;
      return savedAddresses.find((a) => a.isDefault)?.id ?? savedAddresses[0].id;
    });
  }, [savedAddresses]);

  const selectedSavedAddress: Address | undefined = savedAddresses?.find((a) => a.id === selectedAddressId);
  const savedShippingAddress: ShippingAddressPayload | undefined = selectedSavedAddress
    ? {
        label: selectedSavedAddress.label ?? undefined,
        line1: selectedSavedAddress.line1,
        line2: selectedSavedAddress.line2 ?? undefined,
        city: selectedSavedAddress.city,
        state: selectedSavedAddress.state,
        pincode: selectedSavedAddress.pincode,
        country: selectedSavedAddress.country,
      }
    : undefined;

  if (!isAuthenticated) {
    return (
      <div className="px-6 py-16 text-center lg:px-8">
        <p className="text-ink-secondary">Please log in to continue to checkout.</p>
        <Button asChild className="mt-5">
          <Link href="/login?next=/checkout">Log in</Link>
        </Button>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="px-6 py-16 text-center lg:px-8">
        <p className="text-ink-secondary">{brand.cart.emptyMessage}</p>
        <Button asChild className="mt-5">
          <Link href="/collections/all">Continue shopping</Link>
        </Button>
      </div>
    );
  }

  async function handleApplyCoupon() {
    if (!token || !couponCode.trim()) return;
    try {
      const result = await validateCoupon(token, couponCode.trim(), subtotalMinorUnits);
      setDiscountMinorUnits(result.discountMinorUnits);
      setCouponMessage('Coupon applied — you saved on this order.');
    } catch (err) {
      setDiscountMinorUnits(0);
      setCouponMessage(err instanceof ApiError ? err.message : 'Could not apply this coupon.');
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;

    if (savedShippingAddress) {
      void placeOrder(savedShippingAddress);
      return;
    }

    // A new address is validated first, so a missing field or a malformed
    // pincode is named beside the field instead of arriving as an API error at
    // the top of the page after the customer pressed pay. The API still
    // refuses a bad address on its own (ba109bc); this is for the customer.
    void addressForm.handleSubmit((values) =>
      placeOrder({
        line1: values.line1,
        line2: values.line2 || undefined,
        city: values.city,
        state: values.state,
        pincode: values.pincode,
      }),
    )(event);
  }

  async function placeOrder(shippingAddress: ShippingAddressPayload) {
    if (!token) return;

    setSubmitting(true);
    setError('');

    // The order is created first and the gateway is paid second, which is why
    // an abandoned payment leaves a real PENDING order behind rather than
    // nothing. That is deliberate: the server reserves stock inside the same
    // transaction that creates the order, so the shopper cannot lose the item
    // to someone else while the payment modal is open.
    let response: Awaited<ReturnType<typeof createOrder>>;
    try {
      response = await createOrder(token, {
        items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        shippingAddress,
        couponCode: couponCode.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong placing your order.');
      setSubmitting(false);
      return;
    }

    // The SERVER says whether a real gateway is behind this checkout; the
    // client cannot work it out. A PAYMENTS_MODE=simulated deployment
    // (RUNBOOK §13) serves a production web bundle against an API running the
    // mock provider, so a local `NODE_ENV` check would conclude payments are
    // real and open a modal against a key that cannot authenticate — breaking
    // the exact demo deployment the flag exists for.
    //
    // When simulated, the API has already confirmed the payment inline at
    // order creation, so there is nothing left to do but show the confirmation.
    if (response.checkout.simulated) {
      toast.info('Payments are simulated in this environment', {
        description: 'Continuing to the order confirmation without a real charge.',
      });
      finish(response.orderId, response.totalMinorUnits);
      return;
    }

    try {
      const Razorpay = await loadRazorpayCheckout();
      const handlerResponse = await openRazorpayCheckout(Razorpay, {
        checkout: response.checkout,
        amountMinorUnits: response.totalMinorUnits,
        description: `Order ${response.orderId}`,
        prefill: { email: user?.email },
      });

      // Verification is server-side; this only relays the signed result. If it
      // fails the payment may still have gone through, so the shopper is told
      // to check their orders rather than to pay again — the webhook confirms
      // the same payment independently.
      await verifyPayment({
        razorpayOrderId: handlerResponse.razorpay_order_id,
        razorpayPaymentId: handlerResponse.razorpay_payment_id,
        razorpaySignature: handlerResponse.razorpay_signature,
      });

      finish(response.orderId, response.totalMinorUnits);
    } catch (err) {
      if (err instanceof RazorpayCheckoutError) {
        // The order exists and holds stock until the expiry sweep cancels it
        // (FEAT-ORDER-RECONCILIATION). Nothing lets a customer pay for it later,
        // so this must not say so (FEAT-CLAIMS-GATE criterion 10).
        setError(
          `${err.message} Your order is not paid and will be cancelled automatically after ` +
            'about 30 minutes. Your bag is unchanged, so you can place the order again.',
        );
      } else if (err instanceof ApiError) {
        setError(
          'We could not confirm your payment. If you were charged, it will be applied ' +
            'automatically — please check your orders before paying again.',
        );
      } else {
        setError('Something went wrong completing your payment.');
      }
      setSubmitting(false);
    }
  }

  function finish(orderId: string, totalMinorUnits: number) {
    clear();
    router.push(`/checkout/confirmation?orderId=${orderId}&total=${totalMinorUnits}`);
  }

  const finalTotal = subtotalMinorUnits - discountMinorUnits;

  return (
    <div className="px-6 py-8 lg:px-8">
      {/* Back link */}
      <Link href="/cart" className="mb-4 flex items-center gap-1.5 text-sm text-ink-primary hover:underline">
        <span>‹</span> Back
      </Link>

      <form onSubmit={handleSubmit} noValidate className="grid gap-12 lg:grid-cols-2">

        {/* ── Left column: Items overview ─────────────────────────────── */}
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight">
            {brand.checkout.itemsHeadline}
          </h1>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-secondary">
            {brand.checkout.itemsSubtext}
          </p>

          {/* Line items */}
          <div className="mt-6 space-y-3">
            {lines.map((line) => (
              <div key={line.variantId} className="flex items-center gap-5 border border-border-sale p-5">
                <div className="relative h-[90px] w-[120px] shrink-0 overflow-hidden bg-surface-alt">
                  <Image
                    // Same fix as the cart: the real photograph when there is
                    // one. Showing a different ring at the moment someone
                    // parts with money is the worst place for it.
                    src={line.imageUrl ?? getProductStockImage(line.productSlug)}
                    alt={line.productName}
                    fill
                    sizes="120px"
                    className="object-cover"
                  />
                </div>
                <div className="flex-1">
                  <p className="font-medium">{line.productName}</p>
                  <p className="mt-1 text-sm text-ink-secondary">Quantity: {line.quantity}</p>
                </div>
                <p className="font-display font-bold">
                  {formatMinorUnits(line.unitPriceMinorUnits * line.quantity)}
                </p>
              </div>
            ))}
          </div>

          {/* Coupon */}
          <div className="mt-6">
            <label className="text-sm font-medium" htmlFor="coupon">
              Coupon code
            </label>
            <div className="mt-1.5 flex gap-2">
              <Input id="coupon" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} />
              <Button type="button" variant="secondary" onClick={handleApplyCoupon}>
                Apply
              </Button>
            </div>
            {couponMessage && <p className="mt-2 text-sm text-ink-secondary">{couponMessage}</p>}
          </div>

          {/* Shipping */}
          <div className="mt-6">
            <p className="mb-3 font-semibold">{brand.checkout.shippingLabel}</p>
            <div className="flex items-center justify-between rounded-sm border border-brand-ink px-4 py-3.5 text-sm">
              <span className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand-primary" />
                {brand.checkout.standardDeliveryLabel}
              </span>
              <span>Free</span>
            </div>
          </div>
        </div>

        {/* ── Right column: Payment details ───────────────────────────── */}
        <div>
          <h2 className="font-display text-4xl font-bold tracking-tight">
            {brand.checkout.paymentHeadline}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            {brand.checkout.paymentSubtext}
          </p>

          {/* Registration already collected name and email — asking again
              here was pure re-entry with no effect, since neither input was
              ever wired to the order payload or even to Razorpay's prefill
              (which already reads `user.email` directly). Showing the
              account's own details, with a link to change them, replaces
              retyping with confirming. */}
          <div className="mt-6 flex items-center justify-between rounded-sm border border-border-warm px-4 py-3 text-sm">
            <div>
              {user?.name && <p className="font-medium">{user.name}</p>}
              <p className="text-ink-secondary">{user?.email}</p>
            </div>
            <Link href="/profile" className="text-ink-primary underline-offset-2 hover:underline">
              Edit
            </Link>
          </div>

          {/* Saved addresses — picking one skips retyping it. 'new' stays
              selectable even with saved addresses on file, since the address
              for THIS order isn't necessarily one already on the account. */}
          {savedAddresses && savedAddresses.length > 0 && (
            <fieldset className="mt-6">
              <legend className="mb-2 text-sm font-medium text-ink-primary">Shipping address</legend>
              <div className="flex flex-col gap-2">
                {savedAddresses.map((saved) => (
                  <label
                    key={saved.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 text-sm transition-colors ${
                      selectedAddressId === saved.id
                        ? 'border-brand-ink bg-surface-alt'
                        : 'border-border-warm hover:border-brand-ink/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="saved-address"
                      className="mt-1"
                      checked={selectedAddressId === saved.id}
                      onChange={() => setSelectedAddressId(saved.id)}
                    />
                    <span>
                      {saved.label && <span className="block font-medium">{saved.label}</span>}
                      {saved.line1}
                      {saved.line2 ? `, ${saved.line2}` : ''}, {saved.city}, {saved.state} {saved.pincode}
                      {saved.isDefault && <span className="ml-2 text-xs text-ink-muted">(default)</span>}
                    </span>
                  </label>
                ))}
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-sm border p-3 text-sm transition-colors ${
                    selectedAddressId === 'new'
                      ? 'border-brand-ink bg-surface-alt'
                      : 'border-border-warm hover:border-brand-ink/50'
                  }`}
                >
                  <input
                    type="radio"
                    name="saved-address"
                    checked={selectedAddressId === 'new'}
                    onChange={() => setSelectedAddressId('new')}
                  />
                  Use a new address
                </label>
              </div>
            </fieldset>
          )}

          {selectedAddressId === 'new' && (
            <div className="mt-4 flex flex-col gap-1">
              {NEW_ADDRESS_FIELDS.map((field) => {
                const error = addressErrors[field.name]?.message;
                const errorId = `${field.name}-error`;
                return (
                  <div key={field.name}>
                    <label className="pt-4 block text-sm text-ink-primary" htmlFor={field.name}>
                      {field.label}
                    </label>
                    <div
                      className={
                        error ? 'border-b border-feedback-error pb-2' : 'border-b border-border-warm pb-2'
                      }
                    >
                      <input
                        id={field.name}
                        type="text"
                        autoComplete={field.autoComplete}
                        inputMode={'inputMode' in field ? field.inputMode : undefined}
                        maxLength={'maxLength' in field ? field.maxLength : undefined}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? errorId : undefined}
                        {...addressForm.register(field.name)}
                        className="w-full bg-transparent py-1 text-sm text-ink-primary outline-none placeholder:text-ink-muted"
                      />
                    </div>
                    <FieldError id={errorId} message={error} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Order total */}
          <div className="mt-7 space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatMinorUnits(subtotalMinorUnits)}</span>
            </div>
            {discountMinorUnits > 0 && (
              <div className="flex justify-between text-feedback-success">
                <span>Discount</span>
                <span>− {formatMinorUnits(discountMinorUnits)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Shipping</span>
              <span>Free</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
              <span>Total</span>
              <span>{formatMinorUnits(finalTotal)}</span>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-sm text-feedback-error">
              {error}
            </p>
          )}

          <Button type="submit" size="l" className="mt-6 w-full" loading={submitting}>
            {brand.checkout.placeCta}
          </Button>
          {IS_DEV_MODE && (
            <p className="mt-2 text-center text-xs text-ink-muted">
              Dev mode — payments are mocked, no real charge will be made.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
