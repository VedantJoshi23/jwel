import AxeBuilder from '@axe-core/playwright';
import { addToBag } from './helpers';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/**
 * `STD-ACCESSIBILITY` rule 2 — automated accessibility checks run in CI over
 * key journeys, via `axe` in the existing Playwright suite.
 *
 * NFR-5 commits to WCAG 2.1 AA and, until now, **no automated verification of
 * any kind existed** (KC-171). The standard says so about itself: *"Rule 2: CI,
 * once axe lands. Currently nothing is enforced."* That is the same shape as
 * the storefront claims table — a document asserting a capability that did not
 * exist — and it is the commitment the standard calls the least verified in
 * the project and the only one carrying legal exposure.
 *
 * **What this does and does not establish.** Automated checks catch perhaps a
 * third of WCAG issues. The third they catch are the ones that regress
 * silently — a contrast ratio nudged by a palette tweak, an alt attribute lost
 * in a refactor. They do **not** certify AA compliance, and the standard is
 * explicit that claiming so would violate Law 1. Rules 3-7 remain human review.
 */

const WCAG_21_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function scan(page: Page) {
  // `ADR-0019` gave above-the-fold sections a scroll-materialise entrance
  // animation (opacity/scale/blur, ~400ms spring — `lib/motion.ts`'s
  // `springs.ui`). Content that starts already inside the viewport at load
  // triggers that animation immediately, and axe's contrast check rasterises
  // actual painted pixels — scanning mid-fade caught real, if momentary,
  // sub-4.5:1 contrast on category-tile labels, on a computed color no token
  // in the palette specifies. That is a true transient frame, not a settled
  // defect: no assistive technology announces content mid-animation, and a
  // reduced-motion visitor never sees the animation at all. The wait below
  // lets any in-flight entrance animation reach its rest state before the
  // scan — matching what a user actually perceives — rather than chasing the
  // race with more `viewport.amount` tuning on the animation itself.
  await page.waitForTimeout(500);
  return new AxeBuilder({ page }).withTags(WCAG_21_AA).analyze();
}

/** Readable failure output: axe's raw result object is unreadable in CI logs. */
function describeViolations(results: Awaited<ReturnType<typeof scan>>): string {
  return results.violations
    .map((v) => {
      const where = v.nodes
        .map((n) => `        ${n.target.join(' ')}\n          ${n.failureSummary?.replace(/\n/g, ' ')}`)
        .join('\n');
      return `  [${v.impact}] ${v.id} — ${v.help}\n    ${v.helpUrl}\n${where}`;
    })
    .join('\n\n');
}

async function expectNoViolations(page: Page) {
  const results = await scan(page);
  expect(results.violations.length, `\n${describeViolations(results)}\n`).toBe(0);
}

test.describe('Accessibility — WCAG 2.1 AA', () => {
  const publicPages: Array<[name: string, path: string]> = [
    ['the homepage', '/'],
    ['a collection listing', '/collections/all'],
    ['a product detail page', '/product/diamond-halo-ring'],
    ['search results', '/search?q=Diamond'],
    ['the empty cart', '/cart'],
    ['login', '/login'],
    ['register', '/register'],
    ['the FAQ', '/faq'],
    ['shipping and returns', '/shipping'],
  ];

  for (const [name, path] of publicPages) {
    test(`${name} has no automatically detectable AA violations`, async ({ page }) => {
      // `domcontentloaded` for the same reason the other specs use it — the
      // `/_next/image` optimizer stall must not fail a test about markup.
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expectNoViolations(page);
    });
  }

  test('the cart with an item in it', async ({ page }) => {
    // Empty and populated are different documents: the populated one carries
    // quantity steppers, remove buttons and a live total.
    await page.goto('/product/diamond-halo-ring', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});

    await addToBag(page);

    await page.goto('/cart', { waitUntil: 'domcontentloaded' });
    await expectNoViolations(page);
  });
});

/**
 * The admin UI.
 *
 * `STD-ACCESSIBILITY` rule 6 — *colour is never the sole carrier of meaning* —
 * points at the admin status badges specifically, and until now nothing
 * scanned them: no e2e test had ever logged in as an admin, because
 * `prisma:seed` creates one product and no users.
 *
 * CI now creates a throwaway admin (`admin:create`) whose credentials are
 * fixed, public and worthless — the database they exist in is built and
 * destroyed by the job. To run these locally, create the same account:
 *
 *   cd apps/api && ADMIN_EMAIL=e2e-admin@jwel.local \
 *     ADMIN_PASSWORD=e2e-admin-password-not-a-secret npm run admin:create
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@jwel.local';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'e2e-admin-password-not-a-secret';

test.describe.serial('Accessibility — the admin UI', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();

    await page.goto('/login');
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
    await page.getByLabel('Email').fill(ADMIN_EMAIL);
    await page.getByLabel('Password').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();

    // Fails loudly rather than skipping. A silently skipped accessibility
    // scan is indistinguishable from a passing one in a CI summary, which is
    // the whole failure mode this feature exists to remove.
    await expect(
      page.getByText('Invalid email or password'),
      `no admin account — create it with:\n` +
        `  cd apps/api && ADMIN_EMAIL=${ADMIN_EMAIL} ADMIN_PASSWORD=… npm run admin:create`,
    ).toHaveCount(0);
    await expect(page).toHaveURL(/\/profile/);
  });

  test.afterAll(async () => {
    await context.close();
  });

  // Every admin route, not a sample. The unnamed `<select>` this found on the
  // returns queue also existed on pages that happened not to be in the first
  // list, which is the argument for scanning all of them.
  const adminPages: Array<[name: string, path: string]> = [
    ['the dashboard', '/admin'],
    ['the products list', '/admin/products'],
    ['the orders list', '/admin/orders'],
    ['the returns queue', '/admin/returns'],
    ['the review moderation queue', '/admin/reviews'],
    ['the Q&A moderation queue', '/admin/qna'],
    ['the categories page', '/admin/categories'],
    ['the collections page', '/admin/collections'],
    ['the coupons page', '/admin/coupons'],
    ['the customers list', '/admin/customers'],
    ['the inventory page', '/admin/inventory'],
    ['the CMS page', '/admin/cms'],
  ];

  for (const [name, path] of adminPages) {
    test(`${name}`, async () => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
      await expectNoViolations(page);
    });
  }
});

/**
 * The signed-in surfaces, which rule 7 calls the highest-consequence forms:
 * *"checkout and login are the highest-consequence forms; an unlabelled field
 * is unusable with a screen reader."*
 *
 * Serial, with **one** registration for the whole describe. Auth endpoints
 * allow 5 requests per minute per IP outside `NODE_ENV=test`, and
 * `auth.spec.ts` already spends four of them — so one is the budget this file
 * has, and one is what it uses.
 */
test.describe.serial('Accessibility — signed-in surfaces', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    // An explicit context, not `browser.newPage()` — AxeBuilder rejects the
    // implicit one with "Please use browser.newContext()".
    context = await browser.newContext();
    page = await context.newPage();
    await page.goto('/register');
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
    await page.getByLabel('Email').fill(`e2e-a11y-${Date.now()}@e2e.jwel.local`);
    await page.getByLabel('Password', { exact: true }).fill('a-strong-password');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/profile/);
  });

  test.afterAll(async () => {
    await context.close();
  });

  test('the profile page, including its tabs', async () => {
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expectNoViolations(page);
  });

  test('the orders tab', async () => {
    // Tab panels are a common source of AA failures, and the panel's content
    // only exists in the DOM once the tab is selected.
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
    await page.getByRole('tab', { name: 'Orders' }).click();
    await expectNoViolations(page);
  });

  test('the checkout form', async () => {
    await page.goto('/product/diamond-halo-ring', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});

    await addToBag(page);

    await page.goto('/checkout', { waitUntil: 'domcontentloaded' });
    // The real form, not the "please log in" placeholder — that is the
    // document rule 7 is about.
    await expect(page.getByRole('button', { name: 'Place Order' })).toBeVisible();
    await expectNoViolations(page);
  });
});

/**
 * The admin UI on a phone. Separate from the signed-in admin block above,
 * which scans at desktop width, because the failure it guards against only
 * exists when the layout is narrow.
 *
 * Once the admin layout stopped overflowing phones (2026-09-11), each table's
 * scroll container began to scroll for real — and a scrolling region with no
 * focusable content is unreachable by keyboard (`scrollable-region-focusable`).
 * At desktop width the tables fit, so nothing scrolls and nothing is flagged.
 * The session and API are stubbed: this is about markup, not data, and it
 * should not need an admin account or a database.
 */
test.describe('Accessibility — the admin UI on a phone', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.addInitScript(() => {
      localStorage.setItem(
        'jwel-auth',
        JSON.stringify({
          state: { token: 'stub', user: { id: 'a', email: 'admin@example.com', name: 'Admin', role: 'ADMIN' } },
          version: 0,
        }),
      );
    });
    await page.route('**/api/v1/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], page: 1, pageSize: 20, total: 0 }),
      }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('a table page, with the menu closed and open', async ({ page }) => {
    await page.goto('/admin/orders', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('region', { name: 'Orders' })).toBeVisible();
    await expectNoViolations(page);

    await page.getByRole('button', { name: 'Open admin menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Admin' })).toBeVisible();
    await expectNoViolations(page);
  });
});

/**
 * `FEAT-ACCOUNT-LOAD-STATES` criterion 11: the account lists when they could
 * not load, and when the connection is lost. These are different documents from
 * the loaded ones, and nobody sees them on a good day. Stubbed for the same
 * reason as above.
 */
test.describe('Accessibility — account lists that could not load', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      localStorage.setItem(
        'jwel-auth',
        JSON.stringify({
          state: { token: 'stub', user: { id: 'c', email: 'customer@example.com', name: 'Customer', role: 'CUSTOMER' } },
          version: 0,
        }),
      );
    });
  });

  const lists: Array<[name: string, path: string, tab: string | null]> = [
    ['orders', '/profile', 'Orders'],
    ['returns', '/profile', 'Returns'],
    ['saved addresses', '/profile', 'Addresses'],
    ['wishlist', '/wishlist', null],
  ];

  for (const [name, path, tab] of lists) {
    test(`${name}`, async ({ page, context }) => {
      await page.route('**/api/v1/**', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ statusCode: 500, message: 'Simulated failure' }),
        }),
      );
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
      if (tab) await page.getByRole('tab', { name: tab }).click();

      // The request is tried four times first, over about seven seconds.
      await expect(page.getByText(`We couldn't load your ${name}.`)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: `Try again to load your ${name}` })).toBeVisible();
      await expectNoViolations(page);

      await context.setOffline(true);
      await expect(page.getByText(`Your connection is lost. Your ${name} will load when it is back.`)).toBeVisible();
      await expectNoViolations(page);
    });
  }
});

/**
 * `FEAT-CUSTOMER-RETURNS` criterion 8. Stubbed for the same reason as above:
 * only a delivered order offers a return.
 */
test('Accessibility — the return form, from the keyboard', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      'jwel-auth',
      JSON.stringify({
        state: { token: 'stub', user: { id: 'c', email: 'customer@example.com', name: 'Customer', role: 'CUSTOMER' } },
        version: 0,
      }),
    );
  });
  const orderItem = {
    id: 'oi-1', orderId: 'order-1', variantId: 'v-1', productNameSnapshot: 'Diamond Halo Ring',
    quantity: 1, unitPriceMinorUnits: 250000,
  };
  const order = {
    id: 'order-1', status: 'DELIVERED', subtotalMinorUnits: 250000, discountMinorUnits: 0, shippingMinorUnits: 0,
    totalMinorUnits: 250000, createdAt: '2026-08-01T00:00:00Z', items: [orderItem],
  };
  const accepted = {
    id: 'r-1', reason: 'DAMAGED', notes: null, status: 'REQUESTED', refundAmountMinorUnits: null,
    createdAt: '2026-08-02T00:00:00Z', orderItem,
  };
  let requested = false;
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const isPost = route.request().method() === 'POST';
    if (path.endsWith('/returns') && isPost) requested = true;
    const body = path.endsWith('/returns')
      ? isPost ? accepted : requested ? [accepted] : []
      : path.endsWith('/orders') ? { items: [order], page: 1, pageSize: 10, total: 1 } : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify(body),
    });
  });
  await page.goto('/profile', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Orders' }).click();

  const control = page.getByRole('button', { name: 'Request a return' });
  await control.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(/Why are you returning/)).toBeFocused();
  await expectNoViolations(page);

  await page.keyboard.press('Escape');
  await expect(control).toBeFocused();

  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Request return' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Return requested')).toBeFocused();
  await expectNoViolations(page);
});
