/**
 * Every customer-facing claim this storefront makes that the system does not
 * (yet) back — Constitution **Law 1**: *a surface may not assert a capability
 * the system does not have.*
 *
 * `DISC-008` consolidated ten such claims across the storefront. They were
 * recorded in `deploy/RUNBOOK.md` step 0 as a prose table, and a prose table
 * has one failure mode: it goes stale silently. It was already stale — dated
 * 2026-08-06, listing a claim twice, and still describing the return window as
 * unenforced after it had been built.
 *
 * This file is that table, made checkable. `storefront-claims.test.ts` reads
 * the real source files and enforces both directions:
 *
 * - an **outstanding** claim whose text has disappeared means someone fixed
 *   the copy without updating this registry → the test fails, asking for the
 *   entry to be resolved;
 * - a **resolved** claim whose text has reappeared means it came back → the
 *   test fails.
 *
 * So the registry cannot drift from the copy in either direction, and
 * `npm run claims:audit -w @jwel/web -- --strict` turns it into the launch gate the RUNBOOK step
 * always meant to be.
 *
 * **The demo banner is what makes the outstanding entries tolerable.** It tells
 * customers nothing here is real. The change that removes it must empty this
 * list first — that ordering is the whole point of the gate.
 */

export type ClaimStatus = 'outstanding' | 'resolved';

/**
 * *How* a claim was resolved, because the two are opposites to check.
 *
 * - `corrected` — the copy still exists and now says something true, so the
 *   pattern must still be **present**.
 * - `removed` — the surface is gone, so the pattern must be **absent**.
 *
 * The registry originally assumed every claim would be corrected. Most of the
 * remaining ones cannot be: COD is ruled out, customisation does not exist,
 * and the newsletter has no provider — they end by deletion, not rewording.
 */
export type ResolvedBy = 'corrected' | 'removed';

export interface StorefrontClaim {
  id: string;
  /** What the customer is told. */
  claim: string;
  /** Repo-relative source files carrying it, checked by the test. */
  where: string[];
  /**
   * Text that must be present while `outstanding`, and absent once `resolved`.
   * Deliberately a distinctive fragment of the real copy rather than a loose
   * keyword — a pattern that matches half the site proves nothing.
   */
  pattern: RegExp;
  status: ClaimStatus;
  /** Required once `status` is `resolved`. See {@link ResolvedBy}. */
  resolvedBy?: ResolvedBy;
  /** What the system actually does. */
  reality: string;
  /** What has to happen, and by whom. */
  resolution: string;
}

export const STOREFRONT_CLAIMS: StorefrontClaim[] = [
  {
    id: 'cod-available',
    claim: 'Cash on Delivery available under ₹10,000',
    where: ['app/(storefront)/faq/page.tsx'],
    pattern: /COD is available on most pincodes/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'The client ruled COD out (KC-109). PaymentProvider is RAZORPAY only.',
    resolution: 'Removed 2026-09-03 (design/ui-redesign) — no capability is coming, so there was nothing to correct it to.',
  },
  {
    id: 'dispatch-24h',
    claim: 'Dispatched within 24 hours',
    where: [
      'app/(storefront)/faq/page.tsx',
      'app/(storefront)/shipping/page.tsx',
      'lib/brand.ts',
    ],
    pattern: /within 24 hours/,
    status: 'outstanding',
    reality: 'No dispatch SLA exists anywhere in code (KC-013), and shipping is unbuilt (FEAT-SHIPPING).',
    resolution: 'Client decides the real commitment, or the copy stops making one.',
  },
  {
    id: 'delivery-window',
    claim: 'Arrives in 3–6 business days',
    where: ['app/(storefront)/faq/page.tsx', 'app/(storefront)/shipping/page.tsx'],
    pattern: /3–6 business days/,
    status: 'outstanding',
    reality: 'Shiprocket is not integrated — the client account is blocked (KC-101). Nothing measures this.',
    resolution: 'Blocked on FEAT-SHIPPING; until then the copy is a guess.',
  },
  {
    id: 'returns-window',
    claim: 'Returns accepted within 10 days of delivery',
    where: ['app/(storefront)/faq/page.tsx', 'app/(storefront)/shipping/page.tsx'],
    pattern: /within 10 days of delivery/,
    status: 'resolved',
    resolvedBy: 'corrected',
    reality:
      'Backed as of FEAT-SETTINGS-STORE: `returns.window_days` defaults to 10 and is enforced ' +
      'at request time, measured from the DELIVERED status entry.',
    resolution:
      'Done — the copy said 7 days and no window was enforced at all. **Coupled**: an admin ' +
      'changing `returns.window_days` makes this copy wrong again, because static copy cannot ' +
      'read a runtime setting. Flagged at the setting in the registry.',
  },
  {
    id: 'returns-condition',
    claim: 'Unworn pieces in original packaging',
    where: ['app/(storefront)/faq/page.tsx', 'app/(storefront)/shipping/page.tsx'],
    pattern: /original packaging/,
    status: 'outstanding',
    reality:
      'No rule validates condition. A return is accepted on request and judged by a human at ' +
      'the APPROVED step — which is a policy, not an enforced one.',
    resolution:
      'Arguably fine as stated intent rather than a system claim, but it needs the client to ' +
      'confirm they will actually refuse a worn piece.',
  },
  {
    id: 'self-serve-returns',
    claim: 'Start a return from your order history',
    where: ['app/(storefront)/faq/page.tsx'],
    pattern: /Start a return from your order history/,
    status: 'resolved',
    resolvedBy: 'corrected',
    reality:
      'True as of FEAT-CUSTOMER-RETURNS. Every delivered order in the Orders tab carries a ' +
      '"Request a return" control per item, and a Returns tab shows each request\'s status.',
    resolution:
      'Done — the claim was written before the UI existed and the API had been reachable only ' +
      'by an administrator. Note what is still true and deliberate: there is no *cancel* ' +
      'control, because DOM-RETURNS Invariant 6 forbids withdrawing a request. If the FAQ is ' +
      'ever rewritten to promise cancellation, that becomes a new claim.',
  },
  {
    id: 'customisation',
    claim: 'Customisation available on select styles',
    where: ['app/(storefront)/faq/page.tsx'],
    pattern: /can be customised for size or stone colour/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'No customisation capability exists. The fallback is an unstaffed promise to "confirm feasibility".',
    resolution: 'Removed 2026-09-03 (design/ui-redesign) — no capability exists to correct it to.',
  },
  {
    id: 'tarnish-resistant',
    claim: 'Tarnish-resistant plating',
    where: ['app/(storefront)/faq/page.tsx', 'lib/brand.ts'],
    pattern: /tarnish-(resistant|proof)/i,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'A product claim, not a system claim — nothing here could verify it.',
    resolution: 'Removed from the FAQ 2026-09-03 and from the home page 2026-12-30. Re-add only if the client stands behind it.',
  },
  {
    id: 'live-tracking',
    claim: 'Live status for every order, through to delivery',
    where: ['app/(storefront)/faq/page.tsx'],
    pattern: /live status for every order/i,
    status: 'resolved',
    resolvedBy: 'removed',
    reality:
      'An order status timeline exists and is real. Live *shipment* tracking does not, because ' +
      'shipping is unbuilt — so "live" overstated what a customer would see.',
    resolution:
      'Reworded 2026-09-03 to "see the status of every order" — plain, honest, and already true. ' +
      'The exact overclaiming phrase this pattern matches is gone, not corrected in place.',
  },
  {
    id: 'free-shipping-999',
    claim: 'Free shipping on orders above ₹999',
    where: ['lib/brand.ts', 'app/(storefront)/shipping/page.tsx'],
    pattern: /above ₹999/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'Checkout charges no delivery fee on any order, so there is no threshold.',
    resolution:
      'Removed 2026-12-30 by owner decision. The copy now says delivery is free on all orders ' +
      '(see free-delivery). A threshold can return only with a rule that checkout applies.',
  },
  {
    id: 'free-delivery',
    claim: 'Free standard delivery on all orders',
    where: ['app/(storefront)/shipping/page.tsx'],
    pattern: /Free standard delivery on all orders\./,
    status: 'resolved',
    resolvedBy: 'corrected',
    reality: 'True: `OrdersService.create` sets the delivery charge to 0 for every order.',
    resolution: 'Done 2026-12-30. **Coupled**: charging for delivery makes this copy wrong.',
  },
  {
    id: 'sale-and-money-off',
    claim: 'A sale badge, a percentage off, or an amount off at checkout',
    where: ['lib/brand.ts', 'app/(storefront)/page.tsx', 'app/(storefront)/product/[slug]/page.tsx'],
    pattern: /SALE LIVE|% OFF|off at checkout/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'Checkout reduces a total only for a coupon the customer enters. No sale is modelled.',
    resolution:
      'Removed 2026-12-30 by owner decision. Such copy can return when it names a discount that ' +
      'checkout applies.',
  },
  {
    id: 'reference-price',
    claim: 'A struck-out "MRP" with a percentage off',
    where: [
      'app/(storefront)/product/[slug]/page.tsx',
      'components/product/product-price.tsx',
      'components/product/product-card.tsx',
      'components/product/price-tag.tsx',
    ],
    pattern: /\bMRP\b|line-through|compareAt|% OFF/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'No reference price is stored. The price of another option is not one.',
    resolution:
      'Removed 2026-12-30 by owner decision. A product whose options differ in price shows ' +
      '"From" and the lowest. Needs a stored reference price per option before it can return.',
  },
  {
    id: 'pay-later',
    claim: 'An unpaid order can be paid from the orders page',
    where: ['app/(storefront)/checkout/page.tsx'],
    pattern: /can be paid from your orders page/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality:
      'No page or endpoint takes payment for an existing order, and an unpaid one is cancelled ' +
      'after 30 minutes (FEAT-ORDER-RECONCILIATION).',
    resolution: 'Reworded 2026-12-30 to say that the order is not paid and will be cancelled.',
  },
  {
    id: 'newsletter-signup',
    claim: 'Newsletter sign-up — the cart opt-in and the footer form',
    // The **surface**, not `brand.ts`. The strings still exist there, unused;
    // what mattered was whether anything rendered them at a customer.
    where: ['components/layout/footer.tsx'],
    // All four strings, not just the form's two. The headline and subtext
    // sit in a different column, and matching only the form let "Sign up to
    // our newsletter" survive a check that reported the claim resolved.
    pattern: /newsletterCta|newsletterPlaceholder|newsletterHeadline|newsletterSubtext/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality:
      'There was never a working sign-up. The "field" was a <p> with a line drawn under it — ' +
      'you could not type in it — and the button had no handler. No list, no provider, no ' +
      'endpoint behind it either.',
    resolution:
      'Removed from display 2026-08-09 by owner decision, and left as commented markup in ' +
      'footer.tsx with the steps to re-enable it properly — a real provider and a real form ' +
      'first, the markup last. The cart opt-in went earlier, with the server-cart migration.',
  },
  {
    id: 'subscription',
    claim: 'Monthly "Jewel Box" subscription',
    where: ['lib/brand.ts', 'app/(storefront)/page.tsx'],
    pattern: /Jewel Box/,
    status: 'resolved',
    resolvedBy: 'removed',
    reality: 'No model, no module. Deferred pending client feedback (KC-106).',
    resolution:
      'Removed 2026-08-18 by owner decision: the homepage section, the `/subscriptions` route, ' +
      'the footer link, and the sitemap entry are all gone, along with the now-unused ' +
      '`brand.subscription` copy and `subscription-icons.tsx`. Not corrected to true copy — ' +
      'there was never a subscription product behind it.',
  },
  {
    id: 'whatsapp-contact',
    claim: '"WhatsApp us" in the footer',
    where: ['lib/brand.ts'],
    pattern: /WhatsApp us/,
    status: 'resolved',
    resolvedBy: 'corrected',
    reality:
      'True as of 2026-08-08: the client supplied a WhatsApp number and the link is a real ' +
      'wa.me click-to-chat. It used to point at `#` and not even navigate.',
    resolution:
      'Done — but note what it does **not** cover. This is a *contact* channel: a customer ' +
      'starts the conversation. Automated WhatsApp *notifications* need Business API ' +
      'credentials from Meta or a provider, which a phone number is not, so ' +
      'FEAT-WHATSAPP-SMS-NOTIFICATIONS stays blocked. If the footer or FAQ ever promises ' +
      'order updates by WhatsApp, that is a new claim.',
  },
];

export const outstandingClaims = (): StorefrontClaim[] =>
  STOREFRONT_CLAIMS.filter((c) => c.status === 'outstanding');
