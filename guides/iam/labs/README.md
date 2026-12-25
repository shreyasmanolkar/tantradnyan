---
title: "Hands-On IAM Engineering Labs"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Hands-On IAM Engineering Labs

[Guide index](../README.md)

The labs assume familiarity with HTTP, relational keys and transactions, and a shell. The learning path starts with proof of possession and ends with revocable delegated workflows and a federated deal room. Use synthetic data and disposable infrastructure. Each lab distinguishes the executed reference component from the integration work you perform against your own build. For each design problem, identify the condition that the system fails to enforce. Use the verification cases to check whether your design enforces that condition.

| Lab | Exercise |
| --- | --- |
| [1. Cryptographic Identity, Signatures & Phishing-Resistant AuthN](01-proof.md) | Ed25519 challenge, code redemption, opaque session and signed internal token |
| [2. Push-Down Multi-Tenant Isolation & Cryptographic Shredding](02-isolation.md) | PostgreSQL fixture and AES-GCM envelope with tenant-bound associated data |
| [3. Mandatory Access Control & Two-Person Integrity](03-quorum.md) | Rego rules and an operation-bound, distinct-person quorum |
| [4. Hybrid ReBAC + ABAC & Strict Ethical Walls](04-walls.md) | Six-level graph, inheritance cuts, explicit vetoes and existence concealment |

| [5. Secure AI & Pre-Filtered RAG](05-rag.md) | Authorized pgvector candidates and buffered citation verification |
| [6. Zero-Trust Microservices & OBO Agents](06-obo.md) | Scoped exchange claims and effect-time batch cancellation |
| [7. SCIM Provisioning & Distributed Kill-Switch](07-scim.md) | Lifecycle transitions, revocation hints and bounded socket leases |
| [8. B2B2B Federation & Contextual Step-Up](08-federation.md) | Scoped partner login, contextual policy and gated document release | The runnable references use Node's standard library and include SQL, Rego and OpenFGA artifacts where relevant. Node checks were executed with v26.7.0. Lab 1 bound an ephemeral loopback socket. External service, hardware, and browser integrations need verification in the learner's environment. A passing test suite establishes the named invariants under its fixtures and fault schedules. Production release also requires dependency review, interoperability tests, secure operations and independent review.

[Guide review and validation](../REVIEW.md)

For hands-on operating-system exercises, see the [Linux IAM implementation reference](../11-linux-iam/IMPLEMENTATION.md).

For hypervisor-backed workstation compartment exercises, see the [Qubes OS implementation reference](../12-qubes-os/IMPLEMENTATION.md).

Continue with the [AWS IAM implementation workbook](../13-aws-iam/IMPLEMENTATION.md) for a local signed records service and disposable-account comparisons.
