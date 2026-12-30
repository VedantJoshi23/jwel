import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/create-test-app';
import { cleanupTestUser, registerAndLogin, testPrisma, uniqueEmail } from './utils/auth-helpers';

/**
 * Integration rather than unit, deliberately: whether orders sharing a coupon
 * take turns is decided by Postgres, and a mocked Prisma cannot show it
 * (`DOM-PRICING` §8 Edge Case 1).
 */
describe('Coupon redemption when orders arrive together (integration)', () => {
  const ORDERS = 5;
  const STOCK = 50;
  const stamp = Date.now();
  const emails = Array.from({ length: ORDERS }, (_, i) => uniqueEmail(`redeem-${i}`));
  let app: INestApplication;
  let tokens: string[];
  let categoryId: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    app = await createTestApp();
    // Listening once, so that simultaneous requests share one server.
    await app.listen(0, '127.0.0.1');
    tokens = [];
    for (const email of emails) tokens.push((await registerAndLogin(app, email)).token);

    categoryId = (
      await testPrisma.category.create({ data: { name: 'Redemption Test', slug: `redemption-test-${stamp}` } })
    ).id;
    productId = (
      await testPrisma.product.create({
        data: {
          name: 'Redemption Test Piece',
          slug: `redemption-test-${stamp}`,
          categoryId,
          description: 'Fixture for coupon redemption.',
          status: 'PUBLISHED',
        },
      })
    ).id;
    variantId = (
      await testPrisma.productVariant.create({
        data: {
          productId,
          sku: `REDEEM-${stamp}`,
          metal: 'GOLD',
          purity: '18K',
          weightGrams: 1,
          basePriceMinorUnits: 100000,
        },
      })
    ).id;
    await testPrisma.inventory.create({ data: { variantId, quantityOnHand: STOCK } });
  });

  afterEach(async () => {
    const orders = { order: { items: { some: { variantId } } } };
    await testPrisma.couponRedemption.deleteMany({ where: orders });
    await testPrisma.payment.deleteMany({ where: orders });
    await testPrisma.order.deleteMany({ where: orders.order });
    await testPrisma.coupon.deleteMany({ where: { code: { endsWith: `-${stamp}` } } });
    await testPrisma.inventory.update({
      where: { variantId },
      data: { quantityOnHand: STOCK, quantityReserved: 0 },
    });
  });

  afterAll(async () => {
    await testPrisma.inventory.deleteMany({ where: { variantId } });
    await testPrisma.productVariant.deleteMany({ where: { id: variantId } });
    await testPrisma.product.deleteMany({ where: { id: productId } });
    await testPrisma.category.deleteMany({ where: { id: categoryId } });
    for (const email of emails) await cleanupTestUser(email);
    await app.close();
  });

  const createCoupon = (code: string, limits: { maxRedemptions?: number; maxRedemptionsPerUser?: number }) =>
    testPrisma.coupon.create({
      data: {
        code,
        discountType: 'PERCENTAGE',
        value: 10,
        validFrom: new Date(stamp - 86400000),
        validTo: new Date(stamp + 86400000),
        ...limits,
      },
    });

  const placeOrder = (token: string, couponCode: string) =>
    request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        items: [{ variantId, quantity: 1 }],
        shippingAddress: { line1: '1 Test Street', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        couponCode,
      })
      .then((res) => res);

  async function expectAccepted(responses: request.Response[], couponId: string, accepted: number) {
    const ok = responses.filter((r) => r.status === 201);
    const refused = responses.filter((r) => r.status === 400);
    expect([ok.length, refused.length]).toEqual([accepted, responses.length - accepted]);
    for (const r of ok) expect(r.body.totalMinorUnits).toBe(90000);

    // A refused order leaves nothing behind: no order, redemption or stock hold.
    expect(await testPrisma.couponRedemption.count({ where: { couponId } })).toBe(accepted);
    expect(await testPrisma.order.count({ where: { items: { some: { variantId } } } })).toBe(accepted);
    const stock = await testPrisma.inventory.findUniqueOrThrow({ where: { variantId } });
    expect(STOCK - (stock.quantityOnHand - stock.quantityReserved)).toBe(accepted);
  }

  it('different customers: a coupon with two uses is accepted twice', async () => {
    const coupon = await createCoupon(`GLOBAL-${stamp}`, { maxRedemptions: 2 });
    const responses = await Promise.all(tokens.map((token) => placeOrder(token, coupon.code)));
    await expectAccepted(responses, coupon.id, 2);
  });

  it('one customer: a coupon allowed once each is accepted once', async () => {
    const coupon = await createCoupon(`PERUSER-${stamp}`, { maxRedemptionsPerUser: 1 });
    const responses = await Promise.all(tokens.map(() => placeOrder(tokens[0], coupon.code)));
    await expectAccepted(responses, coupon.id, 1);
  });
});
