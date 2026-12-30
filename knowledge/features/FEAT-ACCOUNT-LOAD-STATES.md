---
id: FEAT-ACCOUNT-LOAD-STATES
title: 'Jwel / ELYSIAN — Feature: Account Lists Say When They Could Not Load'
version: 1.0.0
status: Frozen
owner: Architecture
reviewers:
  - Vedant
created: 2026-12-30
updated: 2026-12-30
milestone: M6
category: Features
priority: Medium
depends_on:
  - CONSTITUTION
  - STD-ACCESSIBILITY
required_by: []
related_documents: []
related_domains:
  - DOM-ORDERING
  - DOM-RETURNS
  - DOM-IDENTITY
  - DOM-SHOPPING
related_features:
  - FEAT-CUSTOMER-RETURNS
  - FEAT-WISHLIST-UI
related_decisions: []
tags:
  - feature
  - storefront
risk: Medium
complexity: Low
---

# FEAT-ACCOUNT-LOAD-STATES

**Tier reason:** Medium. There is no new invariant and no call across domains,
but it relies on a High-tier Standard (`STD-ACCESSIBILITY`), so a Low-tier spec
card isn't allowed.

## 1. Overview

Orders, returns, saved addresses and the wishlist show their empty message, or
nothing, whenever they have no data. That includes a failed request and a lost
connection. This feature makes each list tell five situations apart: loading,
loaded, loaded and empty, could not load, and offline.

## 2. Owning Domain

**None: this is how the storefront shows data it reads.** It owns no concept,
like `FEAT-ACCESSIBILITY-AXE`. The four lists belong to Ordering, Returns,
Identity and Shopping, and none of their rules change.

## 3. Acceptance Criteria

**Could not load** means the request failed after its automatic retries.
**Offline** means the browser has reported that it lost its connection. A lost
connection the browser doesn't report ends as "could not load".

1. When a list could not load, or is offline with nothing to show, no message
   says it is empty.
2. When a list could not load, the customer reads which list it is and has a
   "Try again" button.
3. "Try again" asks again. If it works, the list appears without reloading the
   page. The message stays while it is asking, and does not turn back into
   "Loading". If it fails, the button works again.
4. A list is called empty only after the server has answered that it is. For
   saved addresses this adds an empty message, which they don't have today.
5. Offline with nothing to show, the customer reads that the connection is
   lost. There is no "Try again", because it can't do anything. When the
   connection returns, the list loads by itself.
6. The Orders tab offers "Request a return" only on an item with no return
   in the list we have. While returns are loading, could not load, or are offline with
   nothing to show, it isn't offered, and the page says why. If an older
   returns list is on screen, that list is used, and criterion 8 applies.
   *(P1, decided by the owner, `DEL-017`)*
7. After a return request succeeds, that item shows as requested even if
   refreshing the list then fails.
8. When a list is on screen and refreshing it fails or is offline, the list
   stays, with a line saying it may be out of date and a "Try again" button.
   Offline, the line has no button. *(P2, decided by the owner, `DEL-018`)*
9. When saved addresses could not load, a new address can still be added. A
   successful save is confirmed as soon as the server accepts it.
10. The wishlist's share box is shown only with saved items on screen.
11. `axe` finds no violation on a failed state, in the existing Playwright
    suite (`STD-ACCESSIBILITY` rules 1 and 2).
12. A screen reader is told when a list could not load, and told again after a
    second failure. The offline message and the "may be out of date" line are
    announced without interrupting (rule 1, WCAG 2.1 AA status messages).
13. "Try again" works from the keyboard, and focus isn't lost when it is used
    (rule 3).
14. An expired session still leads to the login page.
15. After a change of account, no message or data from the first person remains.

Criterion 6 narrows `FEAT-CUSTOMER-RETURNS` criterion 1 (status Review) while
returns can't be read. That spec is updated in the same change.

## 4. API Surface

None added or changed.

## 5. Events

None.

## 6. Data Changes

None.

## 7. Edge Cases

1. One list fails and the others work: only that list shows the message.
2. An address is saved but the list then can't be refreshed: the save is
   confirmed, and the list follows criterion 2, 5 or 8.
3. A wishlist item is removed but the refresh fails: criterion 8.
4. The browser tab is hidden while a request is being retried. This also pauses
   the request. It shows "Loading", or the failure message if one is
   already there. It never shows a lost connection or an empty message.
5. Several delivered orders while returns can't be read: one message above the
   orders, not one per item, and only if a delivered item is affected.

## 8. Not in this slice

The bag, checkout (including its saved addresses), collections, search, the
save-to-wishlist button and the review status.

## 9. Open Questions

None. Each choice, its basis and who made it are in
`knowledge/decisions/DELEGATION-LOG.md`.
