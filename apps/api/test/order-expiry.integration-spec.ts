import { INestApplication } from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { OrdersService } from '../src/modules/orders/orders.service';
import { InventoryService } from '../src/modules/inventory/inventory.service';
import { createTestApp } from './utils/create-test-app';
import { cleanupTestUser, registerAndLogin, testPrisma, uniqueEmail } from './utils/auth-helpers';

/**
 * `FEAT-ORDER-RECONCILIATION` criteria 9 to 11 against a real database: which
 * orders the filter selects, and what a rollback leaves, are Postgres's answers.
 */
describe('Expiry of unpaid orders (integration)', () => {
  const STOCK = 20;
  const QUANTITY = 2;
  const stamp = Date.now();
  const email = uniqueEmail('expiry');
  let app: INestApplication;
  let service: OrdersService;
  let userId: string;
  let categoryId: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    app = await createTestApp();
    service = app.get(OrdersService);
    userId = (await registerAndLogin(app, email)).userId;
    const slug = `expiry-test-${stamp}`;
    categoryId = (await testPrisma.category.create({ data: { name: 'Expiry Test', slug } })).id;
    productId = (
      await testPrisma.product.create({
        data: { name: 'Expiry Test Piece', slug, categoryId, description: 'Fixture.', status: 'PUBLISHED' },
      })
    ).id;
    variantId = (
      await testPrisma.productVariant.create({
        data: { productId, sku: `EXP-${stamp}`, metal: 'GOLD', weightGrams: 1, basePriceMinorUnits: 100000 },
      })
    ).id;
    await testPrisma.inventory.create({ data: { variantId, quantityOnHand: STOCK } });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await testPrisma.order.deleteMany({ where: { userId } });
    await testPrisma.inventory.update({ where: { variantId }, data: { quantityReserved: 0 } });
  });

  afterAll(async () => {
    await testPrisma.inventory.deleteMany({ where: { variantId } });
    await testPrisma.productVariant.deleteMany({ where: { id: variantId } });
    await testPrisma.product.deleteMany({ where: { id: productId } });
    await testPrisma.category.deleteMany({ where: { id: categoryId } });
    await cleanupTestUser(email);
    await app.close();
  });

  /** A PLACED order holding stock, as checkout leaves it. */
  async function placed(ageMinutes: number, payment?: PaymentStatus): Promise<string> {
    const order = await testPrisma.order.create({
      data: {
        userId,
        status: OrderStatus.PLACED,
        createdAt: new Date(Date.now() - ageMinutes * 60_000),
        subtotalMinorUnits: 200000,
        discountMinorUnits: 0,
        shippingMinorUnits: 0,
        totalMinorUnits: 200000,
        shippingAddress: {},
        items: {
          create: {
            variantId,
            productNameSnapshot: 'Expiry Test Piece',
            variantSnapshot: {},
            quantity: QUANTITY,
            unitPriceMinorUnits: 100000,
          },
        },
        ...(payment && { payment: { create: { provider: 'RAZORPAY', status: payment, amountMinorUnits: 200000 } } }),
      },
    });
    await testPrisma.inventory.update({
      where: { variantId },
      data: { quantityReserved: { increment: QUANTITY } },
    });
    return order.id;
  }

  const statusOf = async (id: string) => (await testPrisma.order.findUniqueOrThrow({ where: { id } })).status;
  const reserved = async () =>
    (await testPrisma.inventory.findUniqueOrThrow({ where: { variantId } })).quantityReserved;

  it.each([
    ['pending', PaymentStatus.PENDING],
    ['failed', PaymentStatus.FAILED],
    ['never started', undefined],
  ])('past the window, payment %s: cancels the order and gives the stock back once', async (_name, payment) => {
    const id = await placed(31, payment);

    await service.expireStalePendingOrders();
    await service.expireStalePendingOrders();

    expect(await statusOf(id)).toBe(OrderStatus.CANCELLED);
    expect(await testPrisma.orderStatusHistory.count({ where: { orderId: id } })).toBe(1);
    expect(await reserved()).toBe(0);
  });

  it('leaves paid and refunded orders, and any order inside the window', async () => {
    const ids = [
      await placed(31, PaymentStatus.SUCCEEDED),
      await placed(31, PaymentStatus.REFUNDED),
      await placed(5, PaymentStatus.FAILED),
      await placed(5),
    ];

    await service.expireStalePendingOrders();

    for (const id of ids) expect(await statusOf(id)).toBe(OrderStatus.PLACED);
    expect(await reserved()).toBe(ids.length * QUANTITY);
  });

  it('keeps an order that is paid after the sweep has read it', async () => {
    const first = await placed(40, PaymentStatus.FAILED);
    const second = await placed(35, PaymentStatus.FAILED);
    const inventory = app.get(InventoryService);
    const release = inventory.release.bind(inventory);
    // Both are read together. Whichever goes first, the other is paid meanwhile.
    jest.spyOn(inventory, 'release').mockImplementationOnce(async (...args) => {
      await testPrisma.payment.updateMany({
        where: { orderId: { in: [first, second] }, order: { status: OrderStatus.PLACED } },
        data: { status: PaymentStatus.SUCCEEDED },
      });
      return release(...args);
    });

    await service.expireStalePendingOrders();

    // The first order's cancellation had not committed when the payments were
    // written, so both payments succeeded; only the second order was still open.
    const statuses = [await statusOf(first), await statusOf(second)].sort();
    expect(statuses).toEqual([OrderStatus.CANCELLED, OrderStatus.PLACED].sort());
    expect(await reserved()).toBe(QUANTITY);
  });

  it('cancels nothing when the stock cannot be released', async () => {
    const id = await placed(31, PaymentStatus.FAILED);
    jest.spyOn(app.get(InventoryService), 'release').mockRejectedValueOnce(new Error('database went away'));

    await service.expireStalePendingOrders();

    expect(await statusOf(id)).toBe(OrderStatus.PLACED);
    expect(await testPrisma.orderStatusHistory.count({ where: { orderId: id } })).toBe(0);
    expect(await reserved()).toBe(QUANTITY);
  });
});
