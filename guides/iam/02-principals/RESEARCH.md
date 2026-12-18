---
title: "Principal-model evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Principal-model evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [OIDC Core §§2 and 8](https://openid.net/specs/openid-connect-core-1_0.html) | Subject namespaces and public or pairwise subjects. Mapping to principal and tenant membership is local policy |
| [SPIFFE Workload API](https://github.com/spiffe/spiffe/blob/main/standards/SPIFFE_Workload_API.md) and [RFC 9334](https://www.rfc-editor.org/rfc/rfc9334.html) | Workload credential delivery and attestation roles. Establish selector, host and verifier trust in the deployment |
| [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html) | Exchange and actor semantics. The permission intersection is the reference platform's design |
| [RFC 7643 §4.2](https://www.rfc-editor.org/rfc/rfc7643.html#section-4.2) and [Zanzibar (2019)](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/) | Group representation and a published authorization consistency design. The example's graph traversal is a local reachability model |

The lab verifies single-tenant joins and canonical person separation with fixture data. External enrollment, cache invalidation, group reachability and migration remain design and deployment checks.
