---
id: DOM-SHIPPING
title: 'Jwel — Domain: Shipping'
version: 1.0.0
status: Frozen
owner: Architecture
reviewers:
  - Vedant
created: 2026-07-09
updated: 2026-12-30
milestone: M5
category: Domains
priority: High
depends_on:
  - ADR-0001
required_by:
  - FEAT-SHIPPING
related_documents:
  - ARCH-001
  - DIVERGENCE-LOG
related_domains:
  - DOM-ORDERING
  - DOM-INVENTORY
related_features:
  - FEAT-DELIVERY-ESTIMATE
related_decisions:
  - ADR-0001
  - ADR-0024
  - ADR-0029
  - ADR-0031
  - ADR-0032
  - ADR-0034
tags:
  - domain
  - shipping
risk: High
complexity: High
---

# Domain: Shipping

> **Scope of this version: what is built.** This spec governs the shipping
> behaviour that is live: the pincode check, the admin's pincode exceptions,
> the shipment tables and the carrier webhook (Phases 0 and 1 of `ADR-0029`).
>
> **Not built:** creating or cancelling a shipment, the tracking poll, customer
> tracking, failed deliveries and returns to origin, and the deliverability
> check at checkout. Each is listed in §9 with the point by which it must
> exist. **No code creates a shipment today**, so the shipment tables stay
> empty and the webhook has nothing to update.
>
> **Gate for what comes next.** Nothing in §9 "Deferred" may be built until
> this spec has been revised to include it and Frozen again (Oriveda `ADR-0005`
> rule 2, `risk: High`; `ADR-0032`).

**Tier:** Full. It owns real data and has invariants of its own.

## 1. Overview

Shipping answers "can we deliver here, and roughly when?", and holds the record
of each physical shipment as the carrier reports it. The carrier aggregator is
Shiprocket (`ADR-0001`), behind one port. Shipping reports what happened to a
shipment as events. It never changes an order itself. The store is prepaid-only
(KC-109, `ADR-0029`), so there is no cash on delivery to own.

## 2. Ownership

### Owns

- Shipments and their status history: at most one shipment per order.
- Pincode exceptions: places the shop has marked as not deliverable, or given
  its own delivery window.
- The answer to a deliverability check. It is worked out on each request and
  never stored.
- The carrier integration, including the webhook and its token.

### Explicitly Does NOT Own

- Order status. Ordering moves itself.
- Payment status and refunds, which belong to Payments and Returns.
- Stock, which belongs to Inventory.
- What the customer is charged for delivery (`ARCH-001` §1.1).

## 3. Invariants

Numbers are kept from earlier versions, because code and ADRs cite them.
Invariants 1 and 6 to 11 are in force. 2, 3 and 5 are deferred, and 4 is
withdrawn.

### Invariant 1

> Shipping never writes `orders`. It publishes an event, and Ordering alone
> applies any change to the order.

**Source:** Constitution Law 5; `ADR-0032`.
**Checked by:** `common/architecture.spec.ts`.

### Invariant 2 — DEFERRED (§9, D1)

> A deliverability check on the delivery pincode happens at checkout before
> payment. A **carrier-verified** "not deliverable" blocks the order; an
> unavailable or failed check does not.

**Source:** `PRODUCT.md` FR-9; `ADR-0029`. Checkout makes no such check today.

### Invariant 3 — DEFERRED (§9, D2)

> Every shipment above ₹50,000 declared value carries Shiprocket's
> per-shipment insurance. At or below that, it may ship uninsured.

**Source:** `ADR-0029` decision 2. No code enforces it, and no product is
priced near it.

### Invariant 4 — WITHDRAWN

**Withdrawn 2026-09-21 by `ADR-0029`:** the store is prepaid-only (KC-109).
Kept for the record.

> COD is disabled for orders above ₹25,000, and for any customer account with
> no previously delivered order.

### Invariant 5 — DEFERRED (§9, D5)

> A failed delivery is resolved (another attempt, or return to origin) within
> 48 hours. After that it is shown to the admin as overdue. It never expires
> silently.

**Source:** a decision in this spec. The 48 hours is a starting figure.

### Invariant 6

> Every deliverability answer says where it came from. Only an answer that came
> from the carrier for that request is marked `CARRIER_VERIFIED`. Everything
> else is marked `ESTIMATED`.

**Source:** Constitution Law 1; `ADR-0024`.

### Invariant 7

> A pincode exception recorded by the shop always wins, over the default
> estimate and over a live carrier answer.

**Source:** `FEAT-DELIVERY-ESTIMATE` §7; `ADR-0024`.

### Invariant 8

> A carrier failure never fails the deliverability check. The answer falls back
> to the default estimate.

**Source:** `ADR-0024`; `ADR-0029`.

### Invariant 9

> The carrier webhook is believed only with the right token. If no token is
> configured, every call is refused.

**Source:** `ADR-0029` decision 3; `STD-SECURITY`.

### Invariant 10

> A shipment's status follows the carrier's own event times. A repeated or
> older report changes nothing. `DELIVERED`, `RTO_DELIVERED` and `CANCELLED`
> are final, and a shipment on its way back to us never returns to the delivery
> path.

A failed delivery (`NDR`) may move to `OUT_FOR_DELIVERY`: that is a second
attempt, not a step backwards. This is why status is ordered by time and not by
rank.

**Source:** §8 case 2; `ADR-0029`.

### Invariant 11

> An order has at most one shipment, a tracking number belongs to at most one
> shipment, and no shipment past `CREATED` lacks a tracking number, unless it
> was cancelled.

**Source:** Constitution Law 4. **Enforced by the database:** two unique
constraints and the `tracked_status_has_awb` check.

## 4. API Surface

| Route | Who | What it does |
| --- | --- | --- |
| `GET /api/v1/shipping/serviceability?pincode=` | Public | Returns `deliverable`, a window in days, and `source` (Invariant 6). `codRequested` is accepted and ignored. |
| `GET`, `POST /api/v1/admin/shipping/pincode-overrides` | Admin, staff | Lists and adds pincode exceptions |
| `PATCH`, `DELETE /api/v1/admin/shipping/pincode-overrides/:id` | Admin, staff | Changes and removes them |
| `POST /api/v1/shipping/webhooks/carrier` | Carrier, by token | Receives a status report (Invariant 9) |

- The webhook compares the `x-api-key` header with `SHIPROCKET_WEBHOOK_SECRET`
  in constant time. It is registered on the API origin, and its address avoids
  the words Shiprocket refuses (`ADR-0029`).
- With the right token the webhook always answers 200, including for an unknown
  tracking number or an unreadable report. Shiprocket will not save a webhook
  that answers otherwise, and sending the same report again would not help.
- Adding, changing or removing a pincode exception is written to the audit log.

## 5. Events

### Publishes

`shipment.picked_up`, `shipment.in_transit`, `shipment.out_for_delivery`,
`shipment.delivered`, `shipment.ndr_raised`, `shipment.rto_initiated`.

Each is published once, after the change is saved, and only if the status
changed. **Nothing listens to them yet** (`ARCH-001` §3). `RTO_DELIVERED` and
`CANCELLED` are recorded but publish nothing.

### Consumes

None.

## 6. Data Ownership

- **`shipments`**: `orderId` (unique, a read reference to `orders`), `provider`,
  `providerOrderId`, `providerShipmentId`, `awbCode` (unique, the tracking
  number), `courierName`, `status`, `trackingUrl`, `estimatedDelivery`,
  `lastEventAt`.
- **`shipment_status_history`**: `shipmentId`, `status`, `note` (the carrier's
  own words), `occurredAt`.
- **`pincode_serviceability_overrides`**: `pincode` (unique), `deliverable`,
  `estimatedMinDays`, `estimatedMaxDays`, `note`. The database checks the
  pincode format, that the window is in order, and that a place marked not
  deliverable has no window.

**Statuses:** `CREATED`, `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `NDR`,
`DELIVERED`, `RTO_INITIATED`, `RTO_DELIVERED`, `CANCELLED`.

There is no `insured` column. It arrives with Invariant 3, if that is built.

The default delivery window (`shipping.default_min_days` and
`shipping.default_max_days`) is kept in Settings, a shared service.

## 7. Dependencies

### Allowed

- **Ordering (read)**: the order id, address snapshot and totals needed to
  create a shipment (`ADR-0032` decision 4). Declared, not used yet.
- **Inventory (command)**: `restock()` when a parcel comes back. Declared, not
  used yet.

Ordering commanding `cancelShipment` is Ordering's dependency, declared in
`DOM-ORDERING` §7.

### Forbidden

- Writing any table owned by another context, including `orders`, `payments`
  and `inventory_items`.
- Reading or writing Identity's data. The order's address snapshot is enough.

```yaml oriveda-boundary
domain: DOM-SHIPPING
paths:
  - "apps/api/src/modules/shipping/**"
allowed_dependencies:
  - DOM-ORDERING
  - DOM-INVENTORY
forbidden_dependencies:
  - DOM-PAYMENTS
  - DOM-IDENTITY
```

The block is the machine-checkable subset of this section (`ADR-0034`). The
prose decides what the block cannot say: read or command, and which tables may
not be written. Shared services (`ARCH-001` §1.2) are deliberately absent, not
forbidden.

## 8. Edge Cases & Validations

1. **The carrier lookup fails or is slow.** The default estimate is returned,
   marked `ESTIMATED` (Invariants 6 and 8).
2. **A report arrives twice, or late.** It is ignored (Invariant 10). Two
   reports arriving together are settled by the database write, so only one
   applies.
3. **A report for a tracking number we don't know.** It is logged and answered
   with 200.
4. **A status we don't recognise.** It is not applied, and a warning is logged.
   Someone must then add it to the mapping, because nothing else will.
5. **A report with no usable tracking number, status or time.** It is ignored
   and logged. The time we received it is never used in place of the event's.
6. **A very long tracking number.** It is read as text, so no digits are lost.
7. **The carrier's live lookup isn't fully configured.** The shop runs on
   estimates and logs an error when it starts. It does not refuse to start,
   because no money is at risk.
8. **The carrier offers no courier for a pincode.** The answer is "not
   deliverable", `CARRIER_VERIFIED`.

## 9. Open Questions

### Deferred

Known rules and features this version does not govern. "Needed by" is the
latest point at which each must be built and Frozen here.

| # | What | Needed by | Until then, we expect |
| --- | --- | --- | --- |
| D1 | Deliverability check at checkout (Invariant 2) | Before the shop takes real payments | An order can be placed for a place we can't deliver to. The shop contacts the customer and cancels it. |
| D2 | Insurance (Invariant 3) | Before any product priced at ₹25,000 or more is published (`ADR-0029`) | Shipments are uninsured. |
| D3 | Creating a shipment (admin action), cancelling it when its order is cancelled, and `shipment.created` | Before staff book couriers through this system | Staff book in Shiprocket's own site and update the order by hand. |
| D4 | A regular check of open shipments, so a lost webhook only delays a status (`ADR-0029` decision 8) | The same release as D3 | No effect, because no shipments exist here. |
| D5 | Failed-delivery queue with the 48-hour limit (Invariant 5) | The same release as D3 | Staff watch Shiprocket's own site. |
| D6 | A parcel that comes back: restock, and ask an admin to decide the refund | The same release as D3 | Staff restock and refund by hand. |
| D7 | Tracking shown to the customer | No later than any promise of tracking on the site | Customers see only the order's status. |

D3 also waits on the shop for its pickup location, package weights and sizes,
and a funded Shiprocket wallet.

### Assumptions

Made without the client, on the owner's decision of 2026-12-29. Each is a
working assumption, not a confirmed fact.

| # | We assume | Basis | If wrong |
| --- | --- | --- | --- |
| A1 | The shop sends only to Indian addresses, one parcel per order | The address form and the one-shipment rule | Split or foreign shipments need a new data model |
| A2 | The default window of 4 to 7 business days is reasonable | Chosen for `ADR-0024`, never measured | Customers get a wrong estimate, marked "Estimated". An admin can change it in Settings. |
| A3 | Marking everywhere as deliverable, unless the shop says otherwise, is acceptable while estimates are used | `ADR-0024` | See D1 |
| A4 | A parcel weighs about 0.25 kg | A placeholder, used only to look up couriers | The estimate may be off. It must be replaced by real weights before D3. |
| A5 | Carrier times without a zone are Indian time | Shiprocket's sample report | Times would be 5½ hours out. Their order would not change. |
| A6 | The carrier's status words are the ones we have mapped | One sample report and public descriptions | Case 4 in §8 |
| A7 | 48 hours suits failed deliveries, and ₹50,000 suits insurance | Starting figures; no data yet | Revisit once real shipments exist |

## Constitution compliance

Law 1: an estimate is always marked as one (Invariant 6), and this spec says
what is not built. Law 4: Invariant 11 and the pincode rules are enforced by
the database. Law 5: no writes across contexts (Invariant 1). Law 6: the
recovery from a lost webhook is D4. It isn't built, so none is claimed, and it
must have been exercised before shipments are created here.

## Revision history

- **1.0.0, 2026-12-30.** Frozen at the scope that is built, reviewed by Vedant.
  Closes `DIV-004`. No rule changed from 0.5.0.
- **0.5.0, 2026-12-30.** Narrowed to what is built, so it can be Frozen and
  close `DIV-004`. Unbuilt rules moved to §9 with a "needed by" point.
  Assumptions listed. Corrected against the code: `DIV-006`, `DIV-007`,
  `DIV-008`.
- **0.4.0, 2026-10-28.** Boundary block added (`ADR-0034`).
- **0.3.0, 2026-10-28.** Declared a bounded context (`ADR-0032`); event names
  corrected (`DIV-003`).
- **0.2.0, 2026-09-21.** Cash on delivery withdrawn; webhook made concrete
  (`ADR-0029`).
