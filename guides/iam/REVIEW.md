---
title: "IAM coverage and review"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# IAM coverage and review

Status **review**. Authoring review by Codex on 2026-12-18. Independent IAM and cryptography review remains pending.

| Syllabus | Coverage checked | Remaining validation |
| --- | --- | --- |
| 1.1–1.4 | Trusted inputs, lifecycle, access invariants, threat model, audit and export workflow. The implementation reference adds API semantics, acceptance versus delivery, idempotency, authorization ordering and incident checks | Run multi-connection and crash/restart checks. Integrate destination-side idempotency and release fencing. Measure visibility equivalence |
| 2.1–2.5 | Principal and person separation, membership and federation, workload bootstrapping, delegated actor and task, nested groups and consistency. The reference adds relational contracts, graph traversal and lifecycle ordering | Validate enrollment and mapping against representative identity providers and workload platforms. Exercise migration, graph changes and delegated cancellation |
| 3.1–3.4 | Signature and PKI mechanics, symmetric primitives and key derivation, hardware boundaries, token formats and verifier failure modes. The reference adds verifier configuration, encrypted data contract, key lifecycle and deployment exercises | Verify integration with actual libraries and hardware. Exercise certificate-bound tokens, compromise withdrawal, AEAD and encrypted backup recovery |
| 4.1–4.5 | Factors, WebAuthn ceremonies, TLS and SPIFFE, Kerberos/LDAP/RADIUS, and adaptive step-up. The reference adds persistence, configuration and recovery contracts | Verify actual authenticators, peer verification, elevation and isolated-site restoration |
| 5.1–5.5 | OAuth grant profiles, OIDC, SAML, exchange and sender binding, and B2B2B federation. The reference specifies callback, key rotation and exchange contracts | Test multiple providers, protocol interoperability and revocation behavior |
| 6.1–6.7 | DAC, two mandatory label models, compartments and ethical walls, RBAC, ABAC, ReBAC, and hybrid composition. The reference specifies persistence and exercises decision semantics | Test concurrent wall selection, serving consistency, obligations and disclosure-equivalent list checks |
| 7.1–7.3 | PAP/PIP/PDP/PEP, decision-to-effect binding, RLS, erasure and pre-filtered retrieval with live output boundaries | Run database tests under real roles and verify model and index boundary behavior |
| 8.1–8.3 | Edge and internal sessions, effect-time fences, revocation windows, WebSockets and SSF/CAEP | Test live events, races, partitions and stop latency. Sub-second latency remains a target, with no benchmark claim |
| 9.1–9.3 | Source-of-truth and transition ownership, SCIM vs. JIT, reviews, PAM, dual control and independently anchored audit | Verify real connectors, leaver closure, emergency drills, retention and restore |
| 10 A–D | Four end-to-end designs cover credential issuance, policy, enforcement, revocation, governance and failure schedules | Run integrated workbook checks. Obtain independent architecture review and deployment-specific assurance |
| 11.1–11.14 | Linux account resolution, authentication, task credentials, DAC and ACLs, privilege delegation, SELinux and AppArmor, systemd service identity, container mapping, enterprise lifecycle and audit. Eight traces connect authorization inputs to kernel effects. | Independent Linux security review and full VM exercises, including PAM, sudo and exec transitions, MAC, systemd and audit. Verify rootless OCI and online and offline enterprise revocation. |
| 12.1–12.14 | Xen and Dom0, qube identity and storage, trust compartment design, qrexec, device and network assignment, platform comparison, enterprise PAW design and recovery. Eight scenarios trace boundary assumptions and authorized effects. | Independent Qubes/Xen and IAM review. Run live qrexec, network, disposable, device and backup exercises on a dedicated Qubes 4.3 test system and validate enterprise integrations. |
| [13.1–13.30](13-aws-iam/README.md) | Principal, credential and decision paths, service metadata, organization controls, reference APIs and persistence, local records service, 18 AWS exercises and ten cases. | Independent AWS policy, database, credential and distributed systems review. Compare with sandbox decisions, including same-account paths, federation, withdrawal and service-specific behavior. |

## Execution evidence

From the repository root, `python3 playground/iam/export/demo.py` exited successfully and printed `12 assertions passed with SQLite 3.53.1`. The exercise covers one in-memory connection with sequential fixtures. It uses real constraints and transactions at the acceptance boundary. It does not exercise actual issuer validation, concurrent database writers, queue delivery or publication.

From the repository root, `python3 playground/iam/policies/demo.py` exited successfully and printed `12 assertions passed for label dominance and hybrid authorization`. The model exercises finite input cases and does not use a remote policy engine.

From the repository root, `python3 playground/iam/revocation/demo.py` exited successfully and printed `12 assertions passed for leased revocation and release fencing`. It uses a supplied clock and already-authenticated snapshots, and exercises no network or destination transaction.

The navigation check covered internal Markdown file targets, code fences, trailing whitespace, section order and presence of all ten modules. Evidence notes describe which sources establish mechanisms and which claims depend on the example's own policy. The publication state stays at review until the independent technical review is recorded.

### Linux IAM validation

The [Module 11 execution record](11-linux-iam/RESEARCH.md#execution-evidence) lists the Linux checks performed in the workspace sandbox and the VM and enterprise checks still required.

### Qubes OS validation

The [Module 12 execution record](12-qubes-os/RESEARCH.md#execution-evidence) records offline qrexec parser checks, documentation validation and the live Qubes and hardware checks still required.

## Engineering lab validation

The [lab index](labs/README.md) links the first four build exercises and their checks. Node v26.7.0 passed seven HTTP proof and code checks, six envelope assertions, six quorum assertions, and nine relationship and disclosure assertions. The HTTP test listened on a temporary IPv4 loopback port. The core proofs use software keys. PostgreSQL integration, browser and authenticator behavior, OPA evaluation, and OpenFGA serving were specified for the learner's environment and were not executed here. The four later labs also passed their Node v26.7.0 executable reference checks for scoped retrieval and citations, delegated claims and mid-batch stop, SCIM state and missed-signal handling, and partner step-up and release checks. Their pgvector, actual model, mTLS/RFC 8693 issuer, SCIM HTTP, Redis, WebSocket, OIDC, WebAuthn, network and PDF integration procedures remain unexecuted here. The revocation test uses a simulated clock. Measure elapsed revocation time in a live integration.

### AWS IAM validation

[Module 13 evidence](13-aws-iam/RESEARCH.md) covers the local signing comparison, nine TypeScript stages, loopback HTTP and embedded PostgreSQL constraints. The AWS worksheet, fault schedules and full management adapter await separate validation.
