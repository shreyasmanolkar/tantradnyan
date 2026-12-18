---
title: "Capstone evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Capstone evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Blueprint | Evidence and boundary |
| --- | --- |
| A | [EO 13526](https://www.archives.gov/isoo/policy-documents/cnsi-eo.html), [FIPS 201-3](https://csrc.nist.gov/pubs/fips/201-3/final) and [DoD CAC](https://www.cac.mil/Common-Access-Card/CAC-Security/) establish public eligibility and credential patterns. The records facility is fictional, with illustrative handling policy |
| B | [PostgreSQL RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [Zanzibar](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/) and [Brewer–Nash](https://cgi.cse.unsw.edu.au/~meyden/3441/brewernash.pdf) ground isolation, relationship consistency and history-based conflicts. The combined platform is a reference design |
| C | [SPIRE concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/) and [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html) ground workload trust and exchange mechanics. Task scopes and tool enforcement are local design |
| D | [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/), [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html) and [SCIM protocol](https://www.rfc-editor.org/rfc/rfc7644.html) ground credential, federation and provisioning operations. The trust bridge and session model need deployment verification |

An integrated deployment and an independent assurance review are pending for each design. Use the companion workbook to identify what to verify in each deployment.
