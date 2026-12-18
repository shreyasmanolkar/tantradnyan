---
title: "Authentication evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Authentication evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) | Authenticator assurance, lifecycle and phishing resistance. Facility examples are illustrative |
| [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/) and [FIDO specifications](https://fidoalliance.org/specifications/) | Ceremonies, origin binding, flags and attestation. Validate selected browser, authenticator and recovery behavior in deployment |
| [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html) and [SPIRE Concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/) | Full TLS 1.3 handshake and workload issuance. Operator trust configuration and resumption policy affect runtime enforcement |
| [RFC 4120](https://www.rfc-editor.org/rfc/rfc4120.html), [RFC 4513](https://www.rfc-editor.org/rfc/rfc4513.html), [RFC 2865](https://www.rfc-editor.org/rfc/rfc2865.html) | Kerberos, LDAP Bind and base RADIUS. Protected transport and deployment variant require separate verification |
| [RFC 9470](https://www.rfc-editor.org/rfc/rfc9470.html) and [RFC 8176](https://www.rfc-editor.org/rfc/rfc8176.html) | Challenge protocol and method vocabulary. Local assurance mapping remains issuer-specific |

Independent review is pending. Test interoperability for browser ceremonies, workload credentials, session elevation, and recovery at a disconnected site.
