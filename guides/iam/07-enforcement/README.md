---
title: "Policy Architecture, Enforcement & Data-Layer Isolation"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent review and database/vector integration validation pending"
---

[Master index](../README.md) · [Module 6](../06-authorization/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence](RESEARCH.md)

# Module 7. Policy Architecture, Enforcement & Data-Layer Isolation

Module 6 defined which facts permit access. This chapter is for engineers who can specify that policy and need to enforce it across APIs, databases, workers and retrieval systems. Trace every path that can disclose or change a record. Decide who owns its policy, which evidence the evaluator may trust, and where the decision becomes a constraint on the effect.

## 7.1 Decoupled Policy Architecture

The access equation is a function over trusted inputs. In a deployed system, policy authoring, fact collection, decision and enforcement have different privileges and failure modes. Separating those responsibilities makes it possible to ask independently whether a rule is correct, whether the input described the request, and whether the effect obeyed the result.

| Responsibility | Mechanics | Physical analog | Software boundary |
| --- | --- | --- | --- |
| Policy Administration Point (PAP) | Defines and publishes policy and metadata | Authorized office sets the checkout rules and approves changes | Versioned policy, schema, tests, review and rollout. Authenticate publishers and record effective revision |
| Policy Information Point (PIP) | Supplies facts with provenance and freshness | Personnel desk confirms assignment and records desk supplies the label | Connectors resolve identity, object, relationship, risk and approval data. Scope queries by tenant and report unavailable facts distinctly |
| Policy Decision Point (PDP) | Evaluates a canonical operation under a policy and fact snapshot | Checkout officer decides if the stated record can leave under the conditions presented | Return decision, reason, binding and obligations. Enforce evaluation budgets and version contracts |
| Policy Enforcement Point (PEP) | Applies the result where access or mutation occurs | Custodian keeps the file secured until approval and release conditions hold | API, queue worker, query boundary or object release gateway. Reject missing or stale evidence where required and atomically enforce obligations where possible |

These are logical responsibilities. They can share a process. NIST's zero-trust architecture describes related policy engine, policy administrator and enforcement point roles. Its policy administrator establishes or shuts down communication paths, which differs from the policy-authoring sense of PAP used here. [NIST SP 800-207 §3](https://csrc.nist.gov/pubs/sp/800/207/final)

```text
Policy author -> PAP -> policy bundle/version -> PDP
                                                  ^
Caller -> PEP -> canonical operation + evidence --+
            |                                     |
            |                          PIP -> authoritative stores
            |
            +<- decision, obligations, revisions, expiry
            |
            +-> enforce exact operation -> effect + audit outcome
```

Do not place raw caller identifiers into a trusted subject or tenant slot. Resolve credentials under a configured profile and derive the action from a canonical handler. When a distributed PDP result crosses a trust boundary, authenticate the channel or use an authenticated decision envelope. Bind it to the subject and actor, object ID and version, canonical operation parameters, intended enforcement point, relevant revisions and expiry. A permit for one R7 version or destination gives no authority for another. If the enforcement point cannot apply a required obligation, stop the effect under the defined policy. Record separately in the audit log whether the system completed the operation.

| Placement | Advantages | Failure mode and operating requirement |
| --- | --- | --- |
| In-process evaluator | No network round trip for a fresh local decision | Policy and data copies may diverge. Publish signed or otherwise authenticated bundles, set maximum staleness and observe revision distribution |
| Sidecar or local service | Shares policy infrastructure near the workload and narrows application dependencies | A compromised host or bypass path can skip mediation. Apply data-layer checks and test sidecar loss |
| Remote PDP | Central policy evaluation and consistent instrumentation across clients | The network, service and source dependencies contribute to tail latency and availability. Pool connections, bound deadlines and distinguish timeout from deny |
| Hybrid | Local stable tenant constraints plus centralized fresh facts for selected actions | Document which results compose and where each layer can veto. Test policy rollout skew under failure |

Availability policy belongs to the action. A records catalog may use a bounded snapshot for public metadata while a sensitive export requires fresher state. Measure the latency of fact reads, evaluation and effect separately, and use traces that identify policy revision and fact age without exposing sensitive attribute values.

## 7.2 Push-Down Security (Database & Storage Layer)

Push-down enforcement makes the data system constrain which rows can participate in an operation. The physical equivalent is a cabinet that opens only the correct tenant's drawers even if a clerk incorrectly asks for the entire room. Database checks are a separate line of defense when the application shares a table or omits a filter.

PostgreSQL row-level security (RLS) policies apply by command and role. `USING` constrains which existing rows can be seen or targeted. `WITH CHECK` constrains new row versions on insert or update where applicable. Enabling RLS without an applicable policy defaults to denial for subjects to which RLS applies. Permissive policies combine by OR. Restrictive policies combine by AND, with an applicable permissive grant required to supply access. Superusers and roles with `BYPASSRLS` bypass these checks, and table owners normally bypass unless force RLS applies. Table privileges still apply. [PostgreSQL 18 §5.9](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

```text
API verified tenant -> begin transaction -> set trusted context
   -> database role with no bypass -> RLS existing / proposed row checks
   -> commit or rollback -> release connection to pool
```

A custom setting carrying the tenant is an application-supplied input to policy. It works as defense against omitted filters when only trusted application SQL can set it. An API that gives the caller arbitrary SQL or arbitrary session setting changes breaks this premise. Use isolated database credentials or stronger database-side context binding if you need protection against a compromised application credential. Scope tenant identity into primary and foreign keys and document storage paths for object blobs, exports, replicas, backups and search indexes. Constraints and error behavior can expose cross-tenant facts if keys collide globally. Review views, privileged functions, maintenance roles and restore jobs independently. PostgreSQL referential integrity checks can bypass row security to preserve integrity, so design and test their externally observable behavior. [PostgreSQL 18 §5.9](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

| Isolation pattern | Appropriate use | Boundary and trade-off |
| --- | --- | --- |
| Shared tables with tenant keys and RLS | Many tenants with common schema and operational requirements | Requires correct role configuration and context at every entry point. Measure policy overhead and noisy-neighbor effects |
| Dedicated schemas or databases | Stronger administrative separation, per-tenant backup and residency requirements | More migrations, connection pools and monitoring. A shared privileged control plane still matters |
| Dedicated deployment and encryption roots | Tenant or compartment requires distinct runtime and key custody | Stronger separation if operators and trust roots are independent. Costs more to run, test and recover |

**Cryptographic shredding** makes encrypted data unrecoverable by destroying the key material needed to recover it. A secure storage facility can destroy the only key to a sealed container while retaining useless ciphertext-like contents. The key hierarchy must match disposal scope. An object DEK supports finer-grained erasure than a KEK shared by many objects, and destroying a shared KEK can make unrelated records inaccessible. Inventory wrapped and unwrapped keys, derivation material, backup and replica copies, plaintext caches and previous exports. Separate reversible key disablement from destruction, require appropriate approval, verify deletion evidence and exercise restore. Destroying a key cannot affect plaintext copies outside its coverage. Coordinate retention and holds with the custodian before disposal. [NIST SP 800-88 Rev. 2, Guidelines for Media Sanitization](https://csrc.nist.gov/pubs/sp/800/88/r2/final)

## 7.3 AI & Unstructured Search Security

Retrieval-augmented generation (RAG) supplies retrieved content to a model. The protected effect starts when text, metadata, or embeddings cross a boundary, including into a third-party reranker or model service. A records officer scopes the shelves to the visitor's permitted cases before collecting passages. The visitor cannot gain access by asking indirectly through a clerk or by asking for the count of restricted files.

```text
Verified caller + tenant + case policy
           |
           v
Authorize candidate scope -> vector or keyword retrieval with filter
           |
           v
Resolve chunk IDs to exact versions -> recheck live access -> build prompt
           |
           v
Model generates answer + citations -> validate IDs/support -> output PEP
```

| Retrieval pattern | Security and quality properties |
| --- | --- |
| Filter candidate records with authorized tenant and case predicates | Only eligible results reach the caller-facing retrieval pipeline. Plan indexes and exact-search fallback when a filter selects few candidates |
| Database RLS plus scoped vector query | Enforce row visibility before returned records reach a reranker or prompt. With pgvector approximate indexes, filtering can occur after the index scan internally, so fewer matching rows may be returned. Distinguish index behavior from which data leaves the trusted database |
| Qdrant payload filter | Constrain returned points by server-supplied metadata predicates. Maintain payload indexes and authoritative label synchronization. Keep alternate retrieval paths inside the same boundary |
| Unfiltered search followed by application post-filtering | Can expose restricted scores, snippets, traces or counts and starve permitted results. Filtering only after model context assembly supplies no confidentiality boundary |

[pgvector documentation, Filtering](https://github.com/pgvector/pgvector#filtering), [Qdrant Filtering](https://qdrant.tech/documentation/search/filtering/)

Define a chunk identity over tenant, document, version and chunk number. Store published label and index revision. An ACL update and asynchronous index job can race. Treat index metadata as a candidate constraint and verify current object and chunk access before content retrieval or model inclusion. Prefer returning IDs inside the trust boundary. Apply equivalent controls to hybrid keyword search, autocomplete, cached answers, summaries, citations and links. Segment caches by authorized scope or revalidate every source before reuse, and handle access narrowing by purging or withholding derived artifacts.

Prompt content can contain instructions that attempt to change model behavior. Pass it as untrusted data. Enforce each tool action outside the model using the verified subject and actor. Require citations to reference the current authorized context and check that cited material supports the claim using a procedure appropriate to the consequence. An authorized, real citation still does not establish factual correctness. For sensitive flows, classify the answer, withhold disallowed output, and constrain streaming so a later verification failure cannot follow earlier disclosure.

### Worked example — retrieve R7 without exposing R8

1. Resolve Ada, T1 and a current relationship scope. The PDP returns permitted case C4 and revision 13. R7 belongs to C4. R8 belongs to a different case.
2. Set transaction-local T1 context and search with a C4 constraint. Expect eligible R7 candidates even when R8 is a closer semantic match.
3. Load exact R7 chunk versions and recheck availability and case access before adding text to a model prompt. Keep counts and trace data scoped to what Ada may see.
4. Return only citations from that verified context. Use a gated export path for protected effects originating from the answer.

| Variation | Expected result |
| --- | --- |
| Reused DB connection from another tenant | Transaction establishes a fresh trusted context or fails closed |
| Chunk index stale after C4 access is revoked | Live check excludes the chunk before model access |
| Candidate set is sparse with ANN | Fewer results or bounded exact-search fallback within the same scope |
| Model cites R8 or an old R7 version | Output gate rejects the citation and withholds or regenerates the affected answer |
| Required PIP is unavailable | Search returns a controlled availability error for the protected corpus |

> **Anti-patterns.** Enforcing only at the API, running tenant queries as the owner, treating index payloads as current authority, adding global top results to model context and filtering the final answer, and destroying shared keys without inventory all break the boundary in different ways.

[Continue to Module 8](../08-revocation/README.md)
