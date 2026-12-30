---
id: DELEGATION-LOG
title: 'Jwel / ELYSIAN — Delegation Log'
version: 0.1.0
status: Draft
owner: Architecture
reviewers: []
created: 2026-12-30
updated: 2026-12-30
milestone: M8
category: Decision
priority: High
depends_on: []
required_by: []
related_documents:
  - INTENT-BRIEF
related_domains: []
related_features:
  - FEAT-ACCOUNT-LOAD-STATES
related_decisions: []
tags:
  - delegation
risk: Medium
complexity: Low
---

# Delegation Log

Kept under Oriveda `ADR-0008` rule 7 (Draft 0.3.1), as a trial for one slice.
Rows are never edited. A correction is a new row that names the old one. Full
answers are in `delegation/`, which the owner keeps outside this public
repository (`DEL-036`).

| ID | Date | Question | Decision | Basis | Who decided | Full text |
| --- | --- | --- | --- | --- | --- | --- |
| DEL-001 | 2026-12-30 | Use delegated review for `FEAT-ACCOUNT-LOAD-STATES`? | Yes, for this slice only | Owner's instruction | owner | Owner's written instruction for the trial, kept outside the repository |
| DEL-002 | 2026-12-30 | Are the bases in the first question list right? | Not ready to send. P1 is Escalated; A2 and A4 are preferences; Q2 and E1 cite the wrong text; M1 to M8 were missing | Review | proxy | `delegation/2026-12-30-proxy-review-1.md` |
| DEL-003 | 2026-12-30 | Is the question list ready for the owner? | Not yet. Drop B2, move M1 into P1, add the reasons against, fix six gaps in the criteria, log every open answer | Review | moderator | `delegation/2026-12-30-moderator-review-1.md` |
| DEL-004 | 2026-12-30 | P1: hide "Request a return" while returns are unknown? | Waiting for the owner. Recommended: hide | Escalated | pending | `delegation/2026-12-30-questions-3.md` |
| DEL-005 | 2026-12-30 | P2: keep a list whose refresh failed? | Waiting for the owner. Recommended: keep, with a notice | Preference, ask first | pending | `delegation/2026-12-30-questions-3.md` |
| DEL-006 | 2026-12-30 | B1: approve the brief? | Waiting for the owner | Reserved | pending | `delegation/2026-12-30-questions-3.md` |
| DEL-007 | 2026-12-30 | P3 to P7, A2, A4, M2 to M6: wording, waiting time, contact, layout, retry, size, announcement, offline, requested item, saved address, empty addresses, one message | Provisional, as in the second list. To be shown in the digest | Preference, show later | builder proposed, proxy agreed | `delegation/2026-12-30-questions-2.md` |
| DEL-008 | 2026-12-30 | M7, M8: offline with a list on screen; removed item still shown | Provisional. They follow P2 | Preference, show later | builder proposed, proxy agreed | `delegation/2026-12-30-questions-3.md` |
| DEL-009 | 2026-12-30 | A1: one shared component? | Yes | Assumed | builder proposed, proxy agreed | `delegation/2026-12-30-questions-2.md` |
| DEL-010 | 2026-12-30 | A3: how is offline detected? | Paused and the library's own online state is false | Assumed (method only) | proxy | `delegation/2026-12-30-questions-3.md` |
| DEL-011 | 2026-12-30 | Are the changes after DEL-003 right, and are the three questions ready? | The choice of questions is right. Ready once three wordings are corrected; no further proxy review needed | Review | proxy | `delegation/2026-12-30-proxy-review-2.md` |
| DEL-012 | 2026-12-30 | Corrects DEL-007 and DEL-008: who proposed each answer? | Proxy proposed M2 to M8 and builder adopted them. Builder proposed P3 to P7 and A2, and proxy agreed, adding the timeout wording to P3. Builder proposed A4, and proxy changed it for the line in P2. The answers are unchanged | Correction | builder, from proxy | `delegation/2026-12-30-proxy-review-2.md` |
| DEL-013 | 2026-12-30 | Which text of B1, P1 and P2 goes to the owner? (DEL-004 to DEL-006 name the third list) | The fourth list. Still waiting for the owner | Correction | pending | `delegation/2026-12-30-questions-4.md` |
| DEL-014 | 2026-12-30 | Are B1, P1 and P2 ready for the owner? | Yes. The builder must first confirm which lines of the brief are the owner's own words | Review | moderator | `delegation/2026-12-30-moderator-review-2.md` |
| DEL-015 | 2026-12-30 | Are the brief's unmarked lines the owner's words? (corrects DEL-013) | No, not all. Checked against the owner's written instructions. The rest are now marked, and the owner gets the fifth list. P1 and P2 are unchanged | Fact looked up | builder | `delegation/2026-12-30-questions-5.md` |
| DEL-016 | 2026-12-30 | B1: approve the brief? (answers DEL-006) | Yes, as drafted: "Agreed with the brief." | Owner's answer | owner | `delegation/2026-12-30-questions-5.md` |
| DEL-017 | 2026-12-30 | P1: hide "Request a return" while returns are unknown? (answers DEL-004) | Yes, hide it: "Fine with hiding the request return button." | Owner's answer | owner | `delegation/2026-12-30-questions-5.md` |
| DEL-018 | 2026-12-30 | P2: keep a list whose refresh failed? (answers DEL-005) | Yes, keep it, with "This may be out of date" and "Try again": "We can go with your recommendation." | Owner's answer, `accepted on recommendation` | owner | `delegation/2026-12-30-questions-5.md` |
| DEL-019 | 2026-12-30 | N1 to N8: choices found while planning the code | Proposed, not built. Waiting for the proxy and the moderator | As marked in the list | builder proposed | `delegation/2026-12-30-questions-6.md` |
| DEL-020 | 2026-12-30 | N1 to N8: are the bases and answers right? | None goes to the owner first. N1 and N6 are preferences, not Cited. N1, N2, N4 and N8 need changes. Earlier answers stand after the brief was reworded | Review | proxy | `delegation/2026-12-30-proxy-review-3.md` |
| DEL-021 | 2026-12-30 | N1 to N8 as changed (follows DEL-019) | Provisional, waiting for the moderator. N1 to N7 to be shown in the digest | Preference, show later (N1 to N7); Assumed, method only (N8) | builder proposed; proxy changed N1, N2, N4, N8 | `delegation/2026-12-30-questions-7.md` |
| DEL-022 | 2026-12-30 | How is offline decided? (replaces the answer in DEL-010) | By N1: with nothing to show, the online state is false and no request is running | Preference, show later | proxy | `delegation/2026-12-30-questions-7.md` |
| DEL-023 | 2026-12-30 | N1 to N8: may the builder start? | Yes, except N4's offline message and N8. Nothing goes to the owner first. Part of N8 is a preference | Review | moderator | `delegation/2026-12-30-moderator-review-3.md` |
| DEL-024 | 2026-12-30 | N3, N4 offline and N8 as changed (follows DEL-021) | Waiting for the proxy | Preference, show later (N3, N4, N8a); Assumed, method only (N8b) | moderator proposed, builder agreed | `delegation/2026-12-30-questions-8.md` |
| DEL-025 | 2026-12-30 | Corrects DEL-022: who decided how offline is told, and is it complete? | Builder proposed it and proxy narrowed it. DEL-022 gives only the rule for nothing to show; the rule for a list on screen is in N1 | Correction | builder, from moderator | `delegation/2026-12-30-questions-7.md` |
| DEL-026 | 2026-12-30 | What did the owner see of the brief before approving it? (adds to DEL-016) | Its content in short, in the message that asked, and the path to the full text. Not the full text in the message | Fact looked up | builder | `delegation/2026-12-30-questions-5.md` |
| DEL-027 | 2026-12-30 | N3, N4 offline, N8a, N8b as changed (answers DEL-024) | Confirmed. Match on the return id so none shows twice, and skip the refresh too when no list is held. The builder may write this code | Review | proxy | `delegation/2026-12-30-proxy-review-4.md` |
| DEL-028 | 2026-12-30 | Does the built change (`43f7fdf`) do what the spec says? | Not yet. Criteria 4, 12 and 15 each fail in one case, and ten planted faults were missed by the tests. The builder agrees and corrects all three | Review | moderator | `delegation/2026-12-30-moderator-review-4.md` |
| DEL-029 | 2026-12-30 | How were the three faults in DEL-028 corrected? | Cancel the running request before asking again; add the polite words 0.1 seconds after their region; after a save, do nothing unless the same person is signed in. The delay was built before it was checked | Criteria 4, 12 and 15; Assumed (the delay) | builder, waiting for the moderator | `delegation/2026-12-30-digest.md` |
| DEL-030 | 2026-12-30 | Does the corrected change (`4db5347`) do what the spec says, and may the digest go to the owner? | Yes, within the limits listed. The digest may go once eight changes are made; no further review of it is needed | Review | moderator | `delegation/2026-12-30-moderator-review-5.md` |
| DEL-031 | 2026-12-30 | What is the basis of the 0.1-second delay? (corrects DEL-029) | What the customer sees because of it is a preference. Only the exact time and the method are assumed. The three corrections were checked in a browser | Preference, show later; Assumed (time and method) | moderator, waiting for the proxy | `delegation/2026-12-30-moderator-review-5.md` |
| DEL-032 | 2026-12-30 | The digest: how does the owner mark each choice? | Waiting for the owner, with decisions D1 to D3 | Owner's answer needed | pending | `delegation/2026-12-30-digest-2.md` |
| DEL-033 | 2026-12-30 | Is the basis of the 0.1-second delay right? (answers DEL-031) | Confirmed, and the choice is agreed. The movement can be avoided with a little more code if the owner dislikes it. A wait of half a second or more would have to be shown to the owner | Review | proxy | `delegation/2026-12-30-proxy-review-5.md` |
| DEL-034 | 2026-12-30 | How does the owner mark rows 1 to 18 of the digest? (answers part of DEL-032) | Fine to assume: "All the assumptions are fine by me." The builder reads this as all 18 rows, not only the three under "Assumed", and told the owner so. D1 to D3 and the number of questions are not answered yet | Owner's answer | owner | `delegation/2026-12-30-owner-answer-digest-2.md` |
| DEL-035 | 2026-12-30 | D1: push this change? (answers part of DEL-032) | Yes, as several commits, one per part, not one: "instead of one gignatic commit, we distribute over multiple" | Owner's answer | owner | `delegation/2026-12-30-owner-answer-decisions.md` |
| DEL-036 | 2026-12-30 | D2: keep the question lists and reviews outside the public repository? (answers part of DEL-032) | "Yes keep questions list outside" | Owner's answer | owner | `delegation/2026-12-30-owner-answer-decisions.md` |
| DEL-037 | 2026-12-30 | D3: freeze `FEAT-ACCOUNT-LOAD-STATES` at 1.0.0? (answers part of DEL-032) | "freezing the feature spec yes" | Owner's answer | owner | `delegation/2026-12-30-owner-answer-decisions.md` |
| DEL-038 | 2026-12-30 | Did three questions before building feel reasonable? (answers the rest of DEL-032) | "Three questions were adequate for our project scenario" | Owner's answer | owner | `delegation/2026-12-30-owner-answer-questions.md` |
| DEL-039 | 2026-12-30 | May this change be released? (missing until now) | Yes: "PR 82 is merged, deploy the web app once CI passes." | Reserved, owner's answer | owner | `delegation/2026-12-30-builder-corrections-after-report.md` |
| DEL-040 | 2026-12-30 | What did the log leave out? (adds to DEL-016 to DEL-018, DEL-034 and DEL-036; corrects the file of DEL-038) | The introduction was edited in `9810829`. The owner got shorter texts than the files cited. The words "Checking returns" were never shown to the owner, whose answer is still needed | Correction | builder, from the report's author | `delegation/2026-12-30-builder-corrections-after-report.md` |
| DEL-041 | 2026-12-30 | Did the answer in DEL-034 cover all 18 rows? | Yes: "The 3 were fine to assume, while the remaining 15 were fine as described." | Owner's answer | owner | `delegation/2026-12-30-owner-answer-after-report.md` |
| DEL-042 | 2026-12-30 | Are the words "Checking returns" fine? (answers DEL-040) | "Yes, checking returns seemed fine." | Owner's answer | owner | `delegation/2026-12-30-owner-answer-after-report.md` |
| DEL-043 | 2026-12-30 | Should the proxy keep the right to assume? | Not from its own knowledge: "Proxy would not assume them, rather proxy will frame those assumptions as questions or verifications to the agent to build over it, so that proxy can make informed assumptions." For the framework's maintainers; no ADR is changed here | Owner's answer | owner | `delegation/2026-12-30-owner-answer-after-report.md` |
