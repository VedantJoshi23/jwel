---
id: ADR-0038
title: Run Each CI Check Once per Change
version: 0.1.1
status: Accepted
owner: Architecture
reviewers:
  - Vedant
created: 2026-12-30
updated: 2026-12-30
milestone: M8
category: Decisions
priority: Medium
depends_on:
  - CONSTITUTION
  - STD-CICD
required_by: []
related_documents: []
related_domains: []
related_features: []
related_decisions:
  - ADR-0033
  - ADR-0034
  - ADR-0036
tags:
  - decision
  - cicd
risk: Medium
complexity: Medium
---

# ADR-0038 — Run Each CI Check Once per Change

*Accepted by the owner (Vedant) on 2026-12-30, with the `STD-CICD` exception, from a summary of both; drafted by Claude. The owner did not say whether they read this text.*

## Context

Every change runs CI twice: on the pull request, and again on `main` after the
merge. For pull requests 76 to 82, `main` had not moved since the pull request
was tested, so the second run tested the same files. A run takes 8 to 9 minutes.
After pull requests 73 and 74, the second run failed on the same files that had
just passed, during the web build. It delayed those releases without finding a
fault in them.

The end-to-end job takes 6 of those minutes, and it waited about 2.5 minutes for
the unit tests first. A change to documents alone ran every test.

## Decision

1. **After a merge, the code checks are skipped if these exact files already
   passed.** A green pull request run leaves a marker named after the hash of
   the whole tree it tested. The run on `main` looks for it, and checks that it
   comes from a successful run of this workflow in this repository. A direct
   push to `main`, or a `main` that moved in between, finds no marker and runs
   everything.
2. **A pull request that changes only documents skips the code checks**, if
   `main` was green where it starts. Documents are `knowledge/`, and Markdown in
   `docs/`, `deploy/` and the root. `knowledge/architecture/` and
   `knowledge/domains/` are **not** among them: a backend test compares them
   with the code (`ADR-0034`). *Corrected 2026-12-30; the first version left
   this out.* `STD-CICD` 1.2.0 records this as an
   exception to its rule 2.
3. **The document and boundary checks run every time.** This keeps `ADR-0034`
   decision 9. The Oriveda validator joins them and blocks on errors, which
   settles what `ADR-0033` point 4 and `ADR-0036` left open.
4. **Any doubt means a full run**: a missing or expired marker, or no answer from
   GitHub. A full run can also be started by hand.
5. **The end-to-end tests start beside the unit tests**, not after them.
6. **Tests are not chosen by which app changed.** The end-to-end tests use both.
7. **CI installs with `npm ci`**, like both images, and reuses downloaded
   packages and the test browser.

## Consequences

- A merge should be confirmed in about a minute instead of 8 to 9, and a full
  run should take about 6. These are estimates until the first runs.
- An intermittent failure gets one chance to show itself per change, not two.
- When a unit test fails, the end-to-end job now runs anyway. It costs time on a
  runner, not waiting time.
- The skip rests on `.github/scripts/plan.sh`. A mistake there could skip a
  check, so a change to it is a change to code and runs everything.
- A run on `main` can be green without having run the tests itself. Its Plan job
  says so, and why.

## Alternatives Considered

- **Drop the run on `main`.** Rejected: a direct push, or a merge onto a `main`
  that had moved, would go untested.
- **Skip tests by app.** Rejected, see decision 6.
- **Keep both full runs.** Rejected for the reasons in Context.

## Revisit Criteria

- A fault reaches `main` that a full run would have caught.
- `main` gets branch protection or a merge queue, which can do this natively.
