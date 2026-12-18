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

## Execution evidence

From the repository root, `python3 playground/iam/export/demo.py` exited successfully and printed `12 assertions passed with SQLite 3.53.1`. The exercise covers one in-memory connection with sequential fixtures. It uses real constraints and transactions at the acceptance boundary. It does not exercise actual issuer validation, concurrent database writers, queue delivery or publication.

From the repository root, `python3 playground/iam/policies/demo.py` exited successfully and printed `12 assertions passed for label dominance and hybrid authorization`. The model exercises finite input cases and does not use a remote policy engine.

From the repository root, `python3 playground/iam/revocation/demo.py` exited successfully and printed `12 assertions passed for leased revocation and release fencing`. It uses a supplied clock and already-authenticated snapshots, and exercises no network or destination transaction.

The navigation check covered internal Markdown file targets, code fences, trailing whitespace, section order and presence of all ten modules. Evidence notes describe which sources establish mechanisms and which claims depend on the example's own policy. The publication state stays at review until the independent technical review is recorded.
