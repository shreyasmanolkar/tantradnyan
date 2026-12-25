---
title: "IAM 101: First-Principles Foundations Guide"
status: review
audience: "Engineers familiar with HTTP, databases, and service design who are new to IAM"
technical_scope_as_of: "2026-12-18. Versioned standards and protocol references appear beside the relevant claims."
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review of Modules 1–13 and deployment-specific integration validation pending."
---

# IAM 101: First-Principles Foundations Guide

An engineer should be able to trace an access decision from evidence to policy to side effect, identify the authority behind every input, and explain when the system will stop honoring a credential or grant. Start with HTTP request handling, relational keys and transactions, and basic networking. The guide introduces cryptographic terms as they become necessary.

The first three modules answer four questions. Which facts determine access? Who can assert each fact, and for how long? How do humans, machines, and delegated actors share a decision model? What does a cryptographic check establish? Modules 4–6 develop authentication, federation and policy models. Modules 7–10 cover enforcement, revocation, operational governance and four integrated architectures. Module 11 applies these ideas to Linux host access, service isolation and enterprise operations. Module 12 adds hypervisor-backed workstation compartments and controlled transfer between them. Module 13 follows the export across AWS accounts and into a signed records service.

Public standards establish the mechanisms. Physical examples use a fictional secure records facility to illustrate controlled entry, credential custody, visitor sponsorship, and independent approval. The examples describe general security patterns. Systems with classified or safety-critical missions require an authorized system specification and independent assurance.

## Master index

| Module | Status |
| --- | --- |
| [1. The Mathematical & Conceptual Axioms of IAM](01-axioms/README.md) | Technical review pending |
| [2. Identity Taxonomy & Principal Modeling](02-principals/README.md) | Technical review pending |
| [3. Cryptographic Foundations of Identity](03-cryptography/README.md) | Technical review pending |
| [4. Authentication (AuthN) Mechanics & Factors](04-authentication/README.md) | Technical review pending |
| [5. Federation & Delegated Authorization Protocols (The Wire Layer)](05-federation/README.md) | Technical review pending |
| [6. The 7 Access Control Models (Authorization Theory)](06-authorization/README.md) | Technical review pending |
| [7. Policy Architecture, Enforcement & Data-Layer Isolation](07-enforcement/README.md) | Technical review pending |
| [8. Session Management, State & Distributed Revocation](08-revocation/README.md) | Technical review pending |
| [9. Identity Lifecycle, Provisioning & Governance (IGA)](09-governance/README.md) | Technical review pending |
| [10. Capstone Architectural Blueprints (Putting It All Together)](10-capstones/README.md) | Technical review pending |
| [11. Linux IAM: From Login to Kernel Enforcement](11-linux-iam/README.md) | Technical review pending |
| [12. Qubes OS: Security Through Compartmentalization](12-qubes-os/README.md) | Technical review pending |
| [13. AWS IAM from signing to enforcement](13-aws-iam/README.md) | Technical review pending |

Read the modules in order. Follow the `export(record)` example as it grows. Module 1 identifies its inputs, Module 2 introduces a delegated caller, and Module 3 authenticates that caller's request and bounds what its token can prove. Work through the expected outcomes by hand or translate the pseudocode into tests in an isolated application. The examples specify properties and expected results. Deployment requires choosing protocol profiles, libraries, storage guarantees, and operational budgets.

The four capstones follow syllabus order. **A** covers a fictional classified records environment using MAC, Bell–LaPadula, compartments, PIV/CAC, and two-person integrity. **B** covers legal and financial SaaS using layered RBAC, ReBAC, ethical walls, RLS, and pre-filtered retrieval. **C** covers a workload and AI agent mesh using SPIFFE/SPIRE, mTLS, token exchange, and Cedar or OPA. **D** covers consumer and B2B2B federation using passkeys, OIDC, home realm discovery, SCIM, and an opaque-to-JWT gateway.

## Editorial standard

These guides use plain, direct English. Name the actor, give each sentence one main idea, and use the same term for the same concept. Give instructions in the order readers perform them and state what they should observe. Keep precise terms and worked examples when they help explain the system.

Use Orwell’s six rules as editing questions. Does a stock figure of speech obscure the meaning? Would a shorter word work? Can you cut a word without losing information? Can you name the actor and use the active voice? Is there an everyday term with the same meaning? Would applying a rule make the explanation worse or less accurate? [George Orwell, “Politics and the English Language”](https://www.orwellfoundation.com/the-orwell-foundation/orwell/essays-and-other-works/politics-and-the-english-language/)

Use ASD-STE100 as guidance for clear technical prose. The repository makes no claim of formal ASD-STE100 compliance or certification. For exact vocabulary and rules, request the current official standard from the Maintenance Group. Keep the full standard and its protected dictionary out of the repository. [ASD-STE100 Maintenance Group download page](https://www.asd-ste100.org/STE_downloads.html)

## Implementation and review navigation

Each module has a main chapter, a companion implementation reference, and evidence and review notes. The main chapters explain the concepts, use physical examples to illustrate them, and show how they affect design choices. The implementation references extend the same records-export platform from the API and database boundary through delegated identity and credential verification. Module 11 follows the platform onto a Linux host and provides disposable-VM exercises.

| Module | Implementation reference | Evidence |
| --- | --- | --- |
| 1 | [Decision and effect contracts](01-axioms/IMPLEMENTATION.md) | [Access-decision evidence](01-axioms/RESEARCH.md) |
| 2 | [Principal store and delegation contracts](02-principals/IMPLEMENTATION.md) | [Principal-model evidence](02-principals/RESEARCH.md) |
| 3 | [Verifier profiles and key operations](03-cryptography/IMPLEMENTATION.md) | [Cryptography evidence](03-cryptography/RESEARCH.md) |
| 4 | [Implementation reference](04-authentication/IMPLEMENTATION.md) | [Evidence and review notes](04-authentication/RESEARCH.md) |
| 5 | [Implementation reference](05-federation/IMPLEMENTATION.md) | [Evidence and review notes](05-federation/RESEARCH.md) |
| 6 | [Implementation reference](06-authorization/IMPLEMENTATION.md) | [Evidence and review notes](06-authorization/RESEARCH.md) |
| 7 | [Policy, row isolation and retrieval](07-enforcement/IMPLEMENTATION.md) | [Evidence and review notes](07-enforcement/RESEARCH.md) |
| 8 | [Revocation state and delivery](08-revocation/IMPLEMENTATION.md) | [Evidence and review notes](08-revocation/RESEARCH.md) |
| 9 | [Lifecycle, SCIM and audit](09-governance/IMPLEMENTATION.md) | [Evidence and review notes](09-governance/RESEARCH.md) |
| 10 | [Blueprint build and verification workbook](10-capstones/IMPLEMENTATION.md) | [Evidence and review notes](10-capstones/RESEARCH.md) |
| 11 | [Linux IAM implementation and verification exercises](11-linux-iam/IMPLEMENTATION.md) | [Evidence and review notes](11-linux-iam/RESEARCH.md) |
| 12 | [Qubes OS architecture and verification exercises](12-qubes-os/IMPLEMENTATION.md) | [Evidence and review notes](12-qubes-os/RESEARCH.md) |
| 13 | [Control plane, provider and AWS comparisons](13-aws-iam/IMPLEMENTATION.md) | [Evidence and policy fixtures](13-aws-iam/RESEARCH.md) |

Follow the [dependency map](DEPENDENCIES.md) to connect the chapters to the runnable exercise. See the [coverage and review record](REVIEW.md) for completed checks and pending integration tests.

## Hands-on engineering labs

[Start the IAM engineering labs](labs/README.md). Labs 1–4 build proof of possession, tenant-isolated encrypted storage, mandatory policy with signed quorum, and a relationship graph with ethical walls. Labs 5–8 extend the build with secure retrieval, delegated workloads, provisioning and revocation, and federated deal-room access.
