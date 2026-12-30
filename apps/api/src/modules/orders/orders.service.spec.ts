import { BadRequestException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentProvider, PaymentStatus, ProductStatus } from '@prisma/client';
import { OrdersService } from './orders.service';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CouponsService } from '../coupons/coupons.service';
import { PaymentsService } from '../payments/payments.service';
import { EventBusService } from '../../common/event-bus/event-bus.service';
import { Role } from '../../common/enums/role.enum';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MetricsService } from '../metrics/metrics.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

const actor: AuthenticatedUser = { userId: 'admin-1', email: 'admin@example.com', role: 'ADMIN' };

type MockPrisma = {
  order: {
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
  };
  orderStatusHistory: { create: jest.Mock };
  productVariant: { findMany: jest.Mock };
  $transaction: jest.Mock;
};

function fakeVariant(id: string, basePriceMinorUnits: number, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id,
    basePriceMinorUnits,
    metal: 'GOLD',
    purity: '18K',
    size: null,
    product: { name: `Product for ${id}`, status: ProductStatus.PUBLISHED, deletedAt: null },
    ...overrides,
  };
}

describe('OrdersService', () => {
  let prisma: MockPrisma;
  let inventory: { commit: jest.Mock; release: jest.Mock; reserve: jest.Mock };
  let coupons: { validateForRedemption: jest.Mock; redeem: jest.Mock };
  let payments: { initiateForOrder: jest.Mock };
  let eventBus: { emit: jest.Mock; on: jest.Mock };
  let auditLog: { record: jest.Mock };
  let metrics: { orderReconciliationTotal: { inc: jest.Mock } };
  let service: OrdersService;
  let tx: {
    order: { create: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    orderStatusHistory: { create: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      order: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      orderStatusHistory: { create: jest.fn() },
      productVariant: { findMany: jest.fn() },
      $transaction: jest.fn((arg) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    };
    tx = {
      order: { create: jest.fn(), update: jest.fn(), updateMany: prisma.order.updateMany },
      orderStatusHistory: prisma.orderStatusHistory,
    };
    inventory = { commit: jest.fn(), release: jest.fn(), reserve: jest.fn() };
    coupons = { validateForRedemption: jest.fn(), redeem: jest.fn() };
    payments = { initiateForOrder: jest.fn() };
    eventBus = { emit: jest.fn(), on: jest.fn() };
    auditLog = { record: jest.fn() };
    metrics = { orderReconciliationTotal: { inc: jest.fn() } };
    service = new OrdersService(
      prisma as unknown as PrismaService,
      inventory as unknown as InventoryService,
      coupons as unknown as CouponsService,
      payments as unknown as PaymentsService,
      eventBus as unknown as EventBusService,
      auditLog as unknown as AuditLogService,
      metrics as unknown as MetricsService,
    );
  });

  describe('refreshRefundState — DOM-RETURNS invariants 8 and 9', () => {
    const actor = { userId: 'admin-1', email: 'admin@example.com', role: 'ADMIN' } as any;
    const refundedItem = { returnRequest: { status: 'REFUNDED' } };
    const openItem = { returnRequest: null };

    it('moves a fully refunded order to REFUNDED', async () => {
      prisma.order.findUnique.mockResolvedValue({
        status: OrderStatus.DELIVERED,
        items: [refundedItem, refundedItem],
      });
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      expect(await service.refreshRefundState('o1', actor)).toBe(true);
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', status: OrderStatus.DELIVERED },
        data: { status: OrderStatus.REFUNDED },
      });
    });

    it('leaves a partially refunded order DELIVERED', async () => {
      // The distinction is carried in the admin presentation layer, not by a
      // PARTIALLY_REFUNDED enum value.
      prisma.order.findUnique.mockResolvedValue({
        status: OrderStatus.DELIVERED,
        items: [refundedItem, openItem],
      });

      expect(await service.refreshRefundState('o1', actor)).toBe(false);
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
    });

    it('records why the order moved', async () => {
      prisma.order.findUnique.mockResolvedValue({
        status: OrderStatus.DELIVERED,
        items: [refundedItem],
      });
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      await service.refreshRefundState('o1', actor);

      expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
        data: {
          orderId: 'o1',
          status: OrderStatus.REFUNDED,
          note: expect.stringContaining('Every item'),
        },
      });
    });

    it('audits against the admin who approved the refund, not "system"', async () => {
      prisma.order.findUnique.mockResolvedValue({
        status: OrderStatus.DELIVERED,
        items: [refundedItem],
      });
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      await service.refreshRefundState('o1', actor);

      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actor,
          entityId: 'o1',
          metadata: expect.objectContaining({ to: OrderStatus.REFUNDED, derived: true }),
        }),
      );
    });

    it('is idempotent — a second call transitions nothing', async () => {
      prisma.order.findUnique.mockResolvedValue({
        status: OrderStatus.REFUNDED,
        items: [refundedItem],
      });
      prisma.order.updateMany.mockResolvedValue({ count: 0 });

      expect(await service.refreshRefundState('o1', actor)).toBe(false);
      expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('404s on an unknown order', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      await expect(service.refreshRefundState('nope', actor)).rejects.toThrow(NotFoundException);
    });

    it('is the only path to REFUNDED — an admin cannot declare it', async () => {
      // Invariant 8 makes REFUNDED a consequence, not an assertion. The admin
      // transition table must not offer it.
      prisma.order.findUnique.mockResolvedValue({
        id: 'o1',
        status: OrderStatus.DELIVERED,
        items: [],
      });

      await expect(
        service.adminUpdateStatus('o1', OrderStatus.REFUNDED, actor),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('confirmPaidPlacedOrders — DOM-ORDERING invariant 12', () => {
    const paidButUnconfirmed = (id: string, amount = 5000) => ({
      id,
      payment: { amountMinorUnits: amount },
    });

    beforeEach(() => {
      prisma.order.findUnique.mockResolvedValue({ status: OrderStatus.PLACED });
      prisma.order.updateMany.mockResolvedValue({ count: 1 });
      prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'o1', user: { email: 'a@b.com' } });
    });

    it('looks only for PLACED orders whose payment SUCCEEDED', async () => {
      prisma.order.findMany.mockResolvedValue([]);

      await service.confirmPaidPlacedOrders();

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: OrderStatus.PLACED,
            payment: { is: { status: PaymentStatus.SUCCEEDED } },
          },
        }),
      );
    });

    it('confirms one and emits order.confirmed with the payment amount', async () => {
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o1', 7500)]);

      expect(await service.confirmPaidPlacedOrders()).toBe(1);
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', status: OrderStatus.PLACED },
        data: { status: OrderStatus.CONFIRMED },
      });
      expect(eventBus.emit).toHaveBeenCalledWith('order.confirmed', {
        orderId: 'o1',
        userEmail: 'a@b.com',
        totalMinorUnits: 7500,
      });
    });

    it('records why the order moved, so the history is not misleading', async () => {
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o1')]);

      await service.confirmPaidPlacedOrders();

      expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
        data: {
          orderId: 'o1',
          status: OrderStatus.CONFIRMED,
          note: expect.stringContaining('reconciliation sweep'),
        },
      });
    });

    it('alerts, because every order it finds was charged and left unconfirmed', async () => {
      // The whole point: a sweep that silently fixes things conceals the bug
      // that made fixing necessary.
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o1')]);

      await service.confirmPaidPlacedOrders();

      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('payment.succeeded was lost'));
      errorSpy.mockRestore();
    });

    it('stays silent when it finds nothing', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.order.findMany.mockResolvedValue([]);

      expect(await service.confirmPaidPlacedOrders()).toBe(0);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(metrics.orderReconciliationTotal.inc).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('does not double-confirm an order the listener won first', async () => {
      // The conditional updateMany matches zero rows, and the customer must
      // not get a second confirmation email.
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o1')]);
      prisma.order.updateMany.mockResolvedValue({ count: 0 });

      expect(await service.confirmPaidPlacedOrders()).toBe(0);
      expect(eventBus.emit).not.toHaveBeenCalled();
      expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
      expect(metrics.orderReconciliationTotal.inc).not.toHaveBeenCalled();
    });

    it('counts each repair for the alert and the metric', async () => {
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o1'), paidButUnconfirmed('o2')]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();

      expect(await service.confirmPaidPlacedOrders()).toBe(2);
      expect(metrics.orderReconciliationTotal.inc).toHaveBeenCalledWith({ outcome: 'confirmed' });
      expect(metrics.orderReconciliationTotal.inc).toHaveBeenCalledTimes(2);
      jest.restoreAllMocks();
    });

    it('refuses to resurrect an order the expiry sweep already cancelled', async () => {
      // Paid after cancellation: the stock was released and may have been
      // sold. This needs a human, not an automatic confirmation.
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.order.findMany.mockResolvedValue([paidButUnconfirmed('o-cancelled')]);
      prisma.order.findUnique.mockResolvedValue({ status: OrderStatus.CANCELLED });

      expect(await service.confirmPaidPlacedOrders()).toBe(0);
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('manual refund'));
      errorSpy.mockRestore();
    });
  });

  describe('expireStalePendingOrders — invariant 11, deliberately quieter', () => {
    it('does not alert on abandoned checkouts', async () => {
      // An abandoned checkout is ordinary customer behaviour. Alerting here
      // would train an operator to ignore the channel invariant 12 needs them
      // to read.
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.order.findMany.mockResolvedValue([{ id: 'o-stale', items: [] }]);
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      expect(await service.expireStalePendingOrders()).toBe(1);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(metrics.orderReconciliationTotal.inc).toHaveBeenCalledWith({ outcome: 'expired' });
      errorSpy.mockRestore();
    });
  });

  describe('onModuleInit / payment.succeeded handling', () => {
    it('registers a payment.succeeded listener that confirms the order and emits order.confirmed', async () => {
      service.onModuleInit();
      expect(eventBus.on).toHaveBeenCalledWith('payment.succeeded', expect.any(Function));

      const handler = eventBus.on.mock.calls[0][1];
      prisma.order.updateMany.mockResolvedValue({ count: 1 });
      prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'o1', user: { email: 'a@b.com' } });

      await handler({ orderId: 'o1', amountMinorUnits: 5000 });

      // Conditional on PLACED, so a concurrent confirmation cannot be
      // overwritten by this one.
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', status: OrderStatus.PLACED },
        data: { status: OrderStatus.CONFIRMED },
      });
      expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
        data: { orderId: 'o1', status: OrderStatus.CONFIRMED, note: 'Payment succeeded' },
      });
      expect(eventBus.emit).toHaveBeenCalledWith('order.confirmed', {
        orderId: 'o1',
        userEmail: 'a@b.com',
        totalMinorUnits: 5000,
      });
    });
  });

  describe('create', () => {
    it('throws BadRequestException when a referenced variant does not exist', async () => {
      prisma.productVariant.findMany.mockResolvedValue([]);
      await expect(
        service.create('u1', { items: [{ variantId: 'ghost', quantity: 1 }], shippingAddress: {} } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when a variant’s product is not PUBLISHED', async () => {
      prisma.productVariant.findMany.mockResolvedValue([
        fakeVariant('v1', 1000, { product: { name: 'X', status: ProductStatus.DRAFT, deletedAt: null } }),
      ]);
      await expect(
        service.create('u1', { items: [{ variantId: 'v1', quantity: 1 }], shippingAddress: {} } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('reserves stock for every line item inside the transaction', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 1000)]);
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockResolvedValue({ checkout: { keyId: 'rzp_test_key', orderId: 'order_rzp1', simulated: false } });

      await service.create('u1', { items: [{ variantId: 'v1', quantity: 3 }], shippingAddress: {} } as any);

      expect(inventory.reserve).toHaveBeenCalledWith('v1', 3, tx);
    });

    it('computes the subtotal as the sum of variant price × quantity', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 1000), fakeVariant('v2', 2000)]);
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockResolvedValue({ checkout: { keyId: 'rzp_test_key', orderId: 'order_rzp1', simulated: false } });

      await service.create('u1', {
        items: [{ variantId: 'v1', quantity: 2 }, { variantId: 'v2', quantity: 1 }],
        shippingAddress: {},
      } as any);

      // 1000*2 + 2000*1 = 4000
      expect(tx.order.create.mock.calls[0][0].data.subtotalMinorUnits).toBe(4000);
      expect(tx.order.create.mock.calls[0][0].data.totalMinorUnits).toBe(4000);
    });

    it('applies a coupon discount to the total and redeems it inside the same transaction', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 10000)]);
      coupons.validateForRedemption.mockResolvedValue({ discountMinorUnits: 1000, coupon: { id: 'coupon-1' } });
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockResolvedValue({ checkout: { keyId: 'rzp_test_key', orderId: 'order_rzp1', simulated: false } });

      await service.create('u1', {
        items: [{ variantId: 'v1', quantity: 1 }],
        shippingAddress: {},
        couponCode: 'SAVE10',
      } as any);

      expect(tx.order.create.mock.calls[0][0].data.totalMinorUnits).toBe(9000);
      expect(coupons.validateForRedemption).toHaveBeenCalledWith('SAVE10', 10000, 'u1', tx);
      expect(coupons.redeem).toHaveBeenCalledWith('coupon-1', 'o1', 'u1', tx);
      expect(payments.initiateForOrder).toHaveBeenCalledWith('o1', 9000, PaymentProvider.RAZORPAY);
    });

    it('checks the coupon before it reserves stock or creates the order', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 10000)]);
      coupons.validateForRedemption.mockRejectedValue(new BadRequestException('limit'));

      await expect(
        service.create('u1', {
          items: [{ variantId: 'v1', quantity: 1 }],
          shippingAddress: {},
          couponCode: 'SAVE10',
        } as any),
      ).rejects.toThrow('limit');

      expect(inventory.reserve).not.toHaveBeenCalled();
      expect(tx.order.create).not.toHaveBeenCalled();
      expect(payments.initiateForOrder).not.toHaveBeenCalled();
    });

    it('initiates payment and returns the client-safe checkout handle', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 1000)]);
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockResolvedValue({ checkout: { keyId: 'rzp_test_key', orderId: 'order_abc', simulated: false } });

      const result = await service.create('u1', {
        items: [{ variantId: 'v1', quantity: 1 }],
        shippingAddress: {},
        paymentProvider: PaymentProvider.RAZORPAY,
      } as any);

      expect(payments.initiateForOrder).toHaveBeenCalledWith('o1', 1000, PaymentProvider.RAZORPAY);
      expect(result).toEqual({
        orderId: 'o1',
        totalMinorUnits: 1000,
        checkout: { keyId: 'rzp_test_key', orderId: 'order_abc', simulated: false },
      });
    });

    it('defaults to RAZORPAY when no payment provider is specified', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 1000)]);
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockResolvedValue({ checkout: { keyId: 'rzp_test_key', orderId: 'order_rzp1', simulated: false } });

      await service.create('u1', { items: [{ variantId: 'v1', quantity: 1 }], shippingAddress: {} } as any);

      expect(payments.initiateForOrder).toHaveBeenCalledWith('o1', 1000, PaymentProvider.RAZORPAY);
    });

    it('compensates (releases stock, cancels the order) and rethrows when payment initiation fails', async () => {
      prisma.productVariant.findMany.mockResolvedValue([fakeVariant('v1', 1000)]);
      tx.order.create.mockResolvedValue({ id: 'o1', items: [] });
      payments.initiateForOrder.mockRejectedValue(new Error('Razorpay is down'));
      tx.order.update.mockResolvedValue({});

      await expect(
        service.create('u1', { items: [{ variantId: 'v1', quantity: 2 }], shippingAddress: {} } as any),
      ).rejects.toThrow('Razorpay is down');

      expect(inventory.release).toHaveBeenCalledWith('v1', 2, tx);
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'o1' },
        data: expect.objectContaining({ status: OrderStatus.CANCELLED }),
      });
    });
  });

  describe('findForUser', () => {
    it('scopes the query to the requesting user only', async () => {
      prisma.order.findMany.mockResolvedValue([]);
      prisma.order.count.mockResolvedValue(0);
      await service.findForUser('u1', { page: 1, pageSize: 10 });
      expect(prisma.order.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException for a nonexistent order', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      await expect(service.findOne('o1', { userId: 'u1', role: Role.CUSTOMER })).rejects.toThrow(NotFoundException);
    });

    it('returns the order to its owner', async () => {
      const order = { id: 'o1', userId: 'u1' };
      prisma.order.findUnique.mockResolvedValue(order);
      expect(await service.findOne('o1', { userId: 'u1', role: Role.CUSTOMER })).toBe(order);
    });

    it('returns the order to STAFF even when they are not the owner', async () => {
      const order = { id: 'o1', userId: 'someone-else' };
      prisma.order.findUnique.mockResolvedValue(order);
      expect(await service.findOne('o1', { userId: 'staff-1', role: Role.STAFF })).toBe(order);
    });

    it('returns the order to ADMIN even when they are not the owner', async () => {
      const order = { id: 'o1', userId: 'someone-else' };
      prisma.order.findUnique.mockResolvedValue(order);
      expect(await service.findOne('o1', { userId: 'admin-1', role: Role.ADMIN })).toBe(order);
    });

    it('throws ForbiddenException for a different CUSTOMER trying to view someone else’s order', async () => {
      const order = { id: 'o1', userId: 'owner' };
      prisma.order.findUnique.mockResolvedValue(order);
      await expect(service.findOne('o1', { userId: 'intruder', role: Role.CUSTOMER })).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('adminUpdateStatus', () => {
    it('throws NotFoundException for a nonexistent order', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      await expect(service.adminUpdateStatus('o1', OrderStatus.CONFIRMED, actor)).rejects.toThrow(NotFoundException);
    });

    it('allows PLACED -> CONFIRMED', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.PLACED, items: [] });
      prisma.order.update.mockResolvedValue({ id: 'o1', status: OrderStatus.CONFIRMED });
      await expect(service.adminUpdateStatus('o1', OrderStatus.CONFIRMED, actor)).resolves.toBeDefined();
    });

    it('rejects an illegal transition, e.g. PLACED -> DELIVERED (skipping intermediate states)', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.PLACED, items: [] });
      await expect(service.adminUpdateStatus('o1', OrderStatus.DELIVERED, actor)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.order.update).not.toHaveBeenCalled();
    });

    it('rejects any transition out of a terminal state (DELIVERED)', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.DELIVERED, items: [] });
      await expect(service.adminUpdateStatus('o1', OrderStatus.CANCELLED, actor)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('commits inventory (decrements on-hand) when transitioning to SHIPPED', async () => {
      const items = [{ variantId: 'v1', quantity: 2 }, { variantId: 'v2', quantity: 1 }];
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.PROCESSING, items });
      prisma.order.update.mockResolvedValue({ id: 'o1', status: OrderStatus.SHIPPED });

      await service.adminUpdateStatus('o1', OrderStatus.SHIPPED, actor);

      expect(inventory.commit).toHaveBeenCalledWith('v1', 2);
      expect(inventory.commit).toHaveBeenCalledWith('v2', 1);
      expect(inventory.release).not.toHaveBeenCalled();
    });

    it('releases reserved inventory when transitioning to CANCELLED', async () => {
      const items = [{ variantId: 'v1', quantity: 3 }];
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.CONFIRMED, items });
      prisma.order.update.mockResolvedValue({ id: 'o1', status: OrderStatus.CANCELLED });

      await service.adminUpdateStatus('o1', OrderStatus.CANCELLED, actor);

      expect(inventory.release).toHaveBeenCalledWith('v1', 3);
      expect(inventory.commit).not.toHaveBeenCalled();
    });

    it('does not touch inventory for a CONFIRMED transition (no commit/release expected)', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.PLACED, items: [{ variantId: 'v1', quantity: 1 }] });
      prisma.order.update.mockResolvedValue({ id: 'o1', status: OrderStatus.CONFIRMED });

      await service.adminUpdateStatus('o1', OrderStatus.CONFIRMED, actor);

      expect(inventory.commit).not.toHaveBeenCalled();
      expect(inventory.release).not.toHaveBeenCalled();
    });

    it('records the optional note in the status history write', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: OrderStatus.PLACED, items: [] });
      prisma.order.update.mockResolvedValue({ id: 'o1', status: OrderStatus.CONFIRMED });

      await service.adminUpdateStatus('o1', OrderStatus.CONFIRMED, actor, 'payment verified manually');

      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            statusHistory: { create: { status: OrderStatus.CONFIRMED, note: 'payment verified manually' } },
          }),
        }),
      );

      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ actor, action: 'order.status_updated', entityType: 'Order', entityId: 'o1' }),
      );
    });
  });

  describe('expireStalePendingOrders', () => {
    const unpaid = [
      { payment: { is: null } },
      { payment: { is: { status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } } } },
    ];
    const staleOrder = {
      id: 'o-stale',
      items: [{ variantId: 'v1', quantity: 2 }],
    };

    it('cancels an unpaid order past the TTL and releases its reserved stock', async () => {
      prisma.order.findMany.mockResolvedValue([staleOrder]);
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      const expired = await service.expireStalePendingOrders();

      expect(expired).toBe(1);
      expect(inventory.release).toHaveBeenCalledWith('v1', 2, tx);
      expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
        data: {
          orderId: 'o-stale',
          status: OrderStatus.CANCELLED,
          note: 'Payment not completed within the allowed window',
        },
      });
    });

    it('considers PLACED orders whose payment is pending, failed or missing', async () => {
      prisma.order.findMany.mockResolvedValue([]);

      await service.expireStalePendingOrders();

      const where = prisma.order.findMany.mock.calls[0][0].where;
      expect(where.status).toBe(OrderStatus.PLACED);
      expect(where.OR).toEqual(unpaid);
      expect(where.createdAt.lt).toBeInstanceOf(Date);
    });

    // THE critical property. If a webhook confirms the order between the
    // findMany and the updateMany, the conditional update matches nothing and
    // the sweep must not touch the stock.
    it('never releases stock for an order that got confirmed mid-sweep', async () => {
      prisma.order.findMany.mockResolvedValue([staleOrder]);
      prisma.order.updateMany.mockResolvedValue({ count: 0 });

      const expired = await service.expireStalePendingOrders();

      expect(expired).toBe(0);
      expect(inventory.release).not.toHaveBeenCalled();
      expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
    });

    // Guards the ordering: the transition is conditional on still being
    // PLACED, which is what makes the race above safe.
    it('transitions conditionally on the order still being PLACED', async () => {
      prisma.order.findMany.mockResolvedValue([staleOrder]);
      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      await service.expireStalePendingOrders();

      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o-stale', status: OrderStatus.PLACED, OR: unpaid },
        data: { status: OrderStatus.CANCELLED },
      });
    });

    it('carries on with the next order when one cannot be expired', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.order.findMany.mockResolvedValue([staleOrder, { id: 'o-next', items: [] }]);
      prisma.order.updateMany.mockResolvedValue({ count: 1 });
      inventory.release.mockRejectedValueOnce(new Error('database went away'));

      expect(await service.expireStalePendingOrders()).toBe(1);
      expect(metrics.orderReconciliationTotal.inc).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });

    it('returns 0 and touches nothing when there is nothing stale', async () => {
      prisma.order.findMany.mockResolvedValue([]);

      expect(await service.expireStalePendingOrders()).toBe(0);
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(inventory.release).not.toHaveBeenCalled();
    });
  });

  describe('confirmPayment when the order was already cancelled', () => {
    // A shopper who pays after the expiry sweep ran. Auto-confirming would
    // promise stock that was released and possibly resold, so this must refuse
    // and escalate rather than quietly resurrect the order.
    it('refuses to resurrect a CANCELLED order, and says so loudly', async () => {
      service.onModuleInit();
      const handler = eventBus.on.mock.calls[0][1];
      prisma.order.findUnique.mockResolvedValue({ status: OrderStatus.CANCELLED });
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await handler({ orderId: 'o-cancelled', amountMinorUnits: 5000 });

      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(eventBus.emit).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('manual refund'));
      errorSpy.mockRestore();
    });

    it('still confirms an order that is not cancelled', async () => {
      service.onModuleInit();
      const handler = eventBus.on.mock.calls[0][1];
      prisma.order.findUnique.mockResolvedValue({ status: OrderStatus.PLACED });
      prisma.order.updateMany.mockResolvedValue({ count: 1 });
      prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'o1', user: { email: 'a@b.com' } });

      await handler({ orderId: 'o1', amountMinorUnits: 5000 });

      expect(eventBus.emit).toHaveBeenCalledWith('order.confirmed', expect.objectContaining({ orderId: 'o1' }));
    });
  });
});
