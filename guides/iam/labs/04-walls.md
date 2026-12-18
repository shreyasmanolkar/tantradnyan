---
title: "Lab 4 — Hybrid ReBAC + ABAC & Strict Ethical Walls"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 4 — Hybrid ReBAC + ABAC & Strict Ethical Walls

[Lab index](README.md) · [Authorization models](../06-authorization/README.md)

## 1. Goal

Build an Organization → Client → Matter → Space → Folder → Document graph. Distinguish optional grant inheritance from mandatory ancestry, make conflicts override owner and admin grants, and combine the graph with trusted contextual conditions.

## 2. Scenario and threat model

A law firm gives its admins broader access and its case teams document ownership. A conflict officer enters an ethical wall that must override access to one matter. An operator can break folder inheritance, while a requester can compare point reads, lists and search. Treat query inputs as untrusted and evaluate under an authoritative tenant, revision and session.

## 3. Design and build requirements

```text
Organization -> Client -> Matter -> Space -> Folder -> Document
                           |                              |
                           +--- conflict follows ---------+
Grants follow optional inheritance edges.

Caller -> read/list/search PEP -> current conflict + contextual facts
                               -> graph candidate check -> scoped response
```

1. Apply [schema.sql](../../../playground/iam/labs/04-walls/schema.sql) to a disposable database and implement writes that check same-tenant, exact parent type, unique parent, and legal transitions. Restrict who can create grants and declare or remove conflicts. Advance a revision when any authority changes.
2. Load [model.fga](../../../playground/iam/labs/04-walls/model.fga) into an isolated OpenFGA store. Use tenant-qualified object IDs. Write the mandatory parent relation on all descendants. For space, folder and document, create an inheritance edge only where grant propagation is allowed. Require every inheritance edge to name the actual parent. The projection service enforces invariants the model cannot express. [OpenFGA Concepts](https://openfga.dev/docs/concepts), [OpenFGA Blocklists](https://openfga.dev/docs/modeling/blocklists)
3. Give Ada an organization admin grant, set the full inheritance chain, and check document viewer. Remove the folder inheritance edge while retaining containment and retest. Add a direct document ownership grant, then add a matter exclusion. Confirm the veto reaches the document through the unchanged ancestry.
4. Implement a shared enforcement gate for point reads and lists. The [snapshot reference](../../../playground/iam/labs/04-walls/gate.mjs) evaluates the graph over scoped facts. Require trusted authentication age and session tenant before returning data. Return equivalent 404 responses for concealed and absent resources. Apply the same scope before ranking, counts, cache reuse, or search disclosure.
5. Use a fresh authority check for conflicts or a serving revision that is known to include the latest veto. A model ID does not prove tuple freshness. Reject an incomplete graph under the stated protected-read policy. [Zanzibar paper](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/)

## 4. Design problem

A proposal gives owner access a shortcut around the main decision. It also responds differently to hidden and absent records. Identify the veto and existence-concealment invariants that the contract must preserve. Then inspect an inheritance cut that deletes containment. Which policy authority loses its path to the item?

## 5. Verification cases

Run `node playground/iam/labs/04-walls/check.mjs`. The nine checks cover inheritance, stale assurance, inheritance cut, direct grant, existence concealment under conflict, list suppression, tenant mismatch, stale snapshot, and invalid ancestry.

Create equivalent fixtures in OpenFGA and verify viewer outcomes. At the application boundary compare status, body, cache headers, counts and page behavior for a concealed fixture and an absent ID. Sample latency distributions under equivalent controlled load. Delay projection after a conflict update and assert the authoritative veto takes effect before cached or projected grants can disclose a result. OpenFGA deployment and timing checks were not run here.

## 6. Reference solution and hardening checks

- Authorize graph writes and preserve same-tenant structural ancestry for all mandatory vetoes.
- Compose graph results and ABAC before returning data. Include checked graph and conflict scope in cache authorization and revalidate changed inputs.
- Protect search, direct reads and negative responses consistently. Distinguish internal deny reasons from external visibility.
- For history-based ethical walls, serialize first-access selection at the conflict class and canonical-person boundary. The supplied graph models preassigned conflicts.
