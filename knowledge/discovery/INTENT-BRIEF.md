---
id: INTENT-BRIEF
title: 'Jwel / ELYSIAN — Intent Brief for Delegated Review'
version: 1.0.0
status: Approved
owner: Architecture
reviewers:
  - Vedant
created: 2026-12-30
updated: 2026-12-30
milestone: M8
category: Discovery
priority: High
depends_on:
  - CONSTITUTION
required_by: []
related_documents:
  - DELEGATION-LOG
related_domains: []
related_features:
  - FEAT-ACCOUNT-LOAD-STATES
related_decisions: []
tags:
  - delegation
risk: Medium
complexity: Low
---

# Intent Brief

What the owner wants, for agents that answer on the owner's behalf (Oriveda
`ADR-0008`, Draft 0.3.1, as a trial). It covers one slice,
`FEAT-ACCOUNT-LOAD-STATES`. Only the owner approves or changes it.

Approved by the owner on 2026-12-30 as drafted. The owner chose the four lists
and the fault to fix; the builder worded the rest (`DEL-015`).

## Goal

When orders, returns, saved addresses or the wishlist can't be loaded, the
customer is told so, and can try again. After a lost connection, the list loads
by itself when the connection returns. They are never told that something is
empty when we don't know.

**Success looks like:** a customer who has orders never reads "You have no
orders yet" because of a fault or a lost connection.

## Where the idea came from

An interface review of this project in December 2026 found it, and the owner
chose it as this slice. No outside guide or product is behind it. Two existing
places in the shop already do this: the full-page error screen and the product
questions list.

## The owner

- **Has experience of:** running this project and its releases.
- **Can judge:** what a customer sees and reads.
- **Prefers a recommendation on:** technical choices.

## Priorities, in order

1. Tell the truth about what we know (Constitution Law 1).
2. Let the customer carry on.
3. Look and sound like the rest of the shop.
4. Keep the change small.

## Fixed

- Only these four lists. The bag, checkout, collections and search are not in
  this slice.
- No change to any Frozen spec.
- No change to the API or the database.
- Nothing is pushed or deployed without the owner's yes.
- No emoji.

## Ask me if

- the work needs a change to a Frozen or High-tier spec, or to the API;
- something that customers can do today would stop working;
- the change would show or store more customer data.
