---
id: ADR-0037
title: Adopt Oriveda v0.4.0 (93f4c7b) — Companion Skill Rules
version: 0.1.0
status: Accepted
owner: Architecture
reviewers:
  - Vedant
created: 2026-12-29
updated: 2026-12-29
milestone: M8
category: Decisions
priority: Medium
depends_on:
  - CONSTITUTION
  - ADR-0007
  - ADR-0036
required_by: []
related_documents:
  - DIVERGENCE-LOG
related_domains: []
related_features: []
related_decisions:
  - ADR-0007
  - ADR-0035
  - ADR-0036
tags:
  - decision
  - oriveda
  - governance
risk: Low
complexity: Low
---

# ADR-0037 — Adopt Oriveda v0.4.0 (93f4c7b)

*Decided by the owner (Vedant) on 2026-12-29, who asked for this upgrade and for this record; drafted by Claude. Vedant is listed as reviewer on that basis; the text itself was not reviewed before it was committed.*

## Context

Oriveda v0.4.0 freezes its `ADR-0009`, the rules for using third-party agent
skills alongside the framework, and adds an optional `companion_skills:`
section to a project's `knowledge/manifest.yaml`. It also carries a Draft,
Oriveda `ADR-0008` (delegated review), which binds nobody until it is Frozen.

The release places no obligations on existing projects. The boundary engine
stays at 0.2.0.

## Decision

1. **The submodule moves to `93f4c7b` (v0.4.0),** and the manifest's
   `framework:` entry records it.
2. **`CLAUDE.md` points to Oriveda `ADR-0009`** for any use of an agent skill,
   and to its rule 9 for no emoji. It restates neither rule.
3. **This upgrade turns on no skill.** In an existing project that takes the
   owner's agreement (Oriveda `ADR-0009` rule 1). What the owner agrees to is
   recorded under `companion_skills:` in the manifest, not here.
4. **Delegated review is not adopted here.** Oriveda `ADR-0008` is a Draft and
   opt-in, so using it is a separate decision by the owner.

## Consequences

- Skills used on jwel are pinned and recorded, lose to a Frozen spec on any
  conflict, and get hooks or network access only with the owner's yes.
- Checks before and after the upgrade give the same result:
  - `oriveda check boundaries --strict`, as CI runs it: 0 violations,
    0 divergences, 0 warnings.
  - `scripts/validate.py --root .`: 2 errors, both there before the upgrade.
    `DIV-004` and `DIV-005` passed their Due date of 2026-12-15 while still
    open. This upgrade doesn't move the dates or close the rows; the log says
    how each can be settled.
- CI still doesn't run the validator, so those two errors fail no build.
