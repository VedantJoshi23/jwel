---
id: FEAT-SHIPPING
title: 'Jwel — Feature: Shiprocket Order Fulfillment & Tracking'
version: 1.0.0
status: Frozen
owner: Architecture
reviewers:
  - Vedant
created: 2026-07-09
updated: 2026-12-30
milestone: M6
category: Features
priority: High
depends_on:
  - DOM-SHIPPING
  - ADR-0001
  - ADR-0029
required_by: []
related_documents:
  - DIVERGENCE-LOG
related_domains:
  - DOM-SHIPPING
related_features:
  - FEAT-DELIVERY-ESTIMATE
related_decisions:
  - ADR-0001
  - ADR-0024
  - ADR-0029
  - ADR-0032
tags:
  - feature
  - shipping
risk: High
complexity: High
---

## Feature: Shiprocket Order Fulfillment & Tracking

> **Scope of this version: Phases 0 and 1, which are live.** Phases 2 to 4 are
> listed in §3.2. None of them may be built until this spec and `DOM-SHIPPING`
> have been revised to include them and Frozen again.

### 1. Overview

This feature connects the shop to Shiprocket (`ADR-0001`). What exists today is
the groundwork: a live delivery lookup that falls back to an estimate, the
tables that will hold shipments, and the webhook that receives the carrier's
status reports. **Staff can't create a shipment here yet, and customers can't
see tracking.**

The pincode box and the admin's pincode exceptions are `FEAT-DELIVERY-ESTIMATE`,
which is Frozen and unchanged.

### 2. Owning Domain

**Owning domain:** `DOM-SHIPPING`. No other domain is called in this version.
When shipments are built, creating one is an admin command that Shipping serves
itself, and Ordering commands only the cancellation (`ADR-0032`).

### 3. Acceptance Criteria

#### 3.1 In this version

- [x] If Shiprocket's lookup fails or times out, the caller gets the default
      estimate, marked `ESTIMATED`, and not an error.
- [x] If the lookup isn't fully configured in production, the shop starts,
      uses estimates and logs an error.
- [x] An answer is marked `CARRIER_VERIFIED` only when the carrier gave it. A
      pincode exception recorded by the shop wins over the carrier.
- [x] The webhook refuses a missing or wrong token with 401, and refuses every
      call if no token is configured.
- [x] The webhook answers 200 to an unknown tracking number and to an
      unreadable report, and changes nothing.
- [x] A repeated or older report changes nothing. A delivered, returned or
      cancelled shipment never changes again.
- [x] A second delivery attempt after a failed one is accepted. A parcel on its
      way back never returns to the delivery path.
- [x] Each applied status is saved with the carrier's own words. Its event is
      published after the save.
- [x] Shiprocket's own "Test Webhook" passes. *Checked on the live site
      2026-09-21.*

#### 3.2 Not in this version

The criteria stay here so they aren't lost. `DOM-SHIPPING` §9 says when each is
needed.

| Phase | Criterion | `DOM-SHIPPING` §9 |
| --- | --- | --- |
| 3 | At checkout, a carrier-verified "not deliverable" blocks the order before payment. A failed check does not. | D1 |
| 2 | An admin can create the shipment for a packed `PROCESSING` order. The tracking number is saved, and the order becomes `SHIPPED` only after `shipment.created`. | D3 |
| 2 | An empty Shiprocket wallet is reported as such. The order stays `PROCESSING`, with no shipment. | D3 |
| 2 | Cancelling an order before pickup also cancels its shipment at Shiprocket. | D3 |
| 2 | Open shipments are checked regularly, so a lost webhook only delays a status. | D4 |
| 3 | A customer can see the shipment's status and tracking link on their order. | D7 |
| 4 | A failed delivery appears in an admin queue, where staff choose another attempt or a return. After 48 hours it is marked overdue. | D5 |
| 4 | A returned parcel restocks the item and asks an admin to decide the refund. | D6 |

**Order of delivery.** `DOM-SHIPPING` §9 wants D4, D5 and D6 in the same release
as D3, so Phases 2 and 4 now ship together. D1 is tied to taking real payments,
not to a phase.

**Withdrawn** by `ADR-0029`: cash on delivery (KC-109). **Not planned** until a
product is priced at ₹25,000 or more: insurance (D2).

### 4. API Surface

A subset of `DOM-SHIPPING` §4: `GET /api/v1/shipping/serviceability` and
`POST /api/v1/shipping/webhooks/carrier`.

### 5. Events

Publishes the six `shipment.*` events in `DOM-SHIPPING` §5. Nothing listens to
them yet. Consumes none.

### 6. Data Changes

`shipments` and `shipment_status_history`, as in `DOM-SHIPPING` §6. Both were
added by migration `20260921120000_add_shipments`. No existing table changed.

### 7. Edge Cases & Validations

Numbers 1 and 2 are cited in code. All are detailed in `DOM-SHIPPING` §8.

1. The carrier lookup fails or times out: the default estimate is returned.
2. A report is repeated or arrives out of order: it is ignored.
3. The tracking number is unknown: 200 and a log line.
4. The status isn't recognised: it isn't applied, and a warning is logged.
5. The report can't be read: 200 and a warning.

### 8. Non-Functional Considerations

| Standard | How it applies |
| --- | --- |
| `STD-API` | Versioned routes. The webhook is public and authenticated by its token, like the payment webhook. |
| `STD-DATABASE` | `shipments.orderId` is a read reference. No table of another context is written. |
| `STD-SECURITY` | The token is compared in constant time. The carrier has no replay protection, so ignoring older reports is what makes a replay harmless. |
| `STD-TESTING` | Every criterion in §3.1 except the live "Test Webhook" check has an automated test. |
| `STD-OBSERVABILITY` | Failed lookups, unknown statuses and unreadable reports are logged. |
| `STD-ACCESSIBILITY` | No screens in this version. |

### 9. Definition of Done

- [x] The carrier adapter's lookup is built and tested against a mocked carrier.
- [x] The migration is applied to production (2026-09-21).
- [x] The webhook is tested for a wrong token, a repeated report and an
      out-of-order report, and is registered in Shiprocket.
- [x] `DOM-SHIPPING` matches the code, with no open divergence.

### Open Questions

None for this version. The assumptions behind it are in `DOM-SHIPPING` §9.

### Revision history

- **1.0.0, 2026-12-30.** Frozen at the scope that is built, reviewed by Vedant.
  Closes `DIV-005`. No rule changed from 0.3.0.
- **0.3.0, 2026-12-30.** Narrowed to what is built, so it can be Frozen and
  close `DIV-005`. Later phases moved to §3.2. Event names and the
  shipment-creation route corrected to `ADR-0032`.
- **0.2.0, 2026-09-21.** Cash on delivery withdrawn; webhook made concrete
  (`ADR-0029`).
