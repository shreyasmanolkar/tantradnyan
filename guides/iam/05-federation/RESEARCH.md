---
title: "Federation evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Federation evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [OAuth 2.1 draft-18](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1-18), [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html), [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628.html) | Distinguish the consolidation draft from published OAuth security guidance and protocol extensions |
| [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html) and [Discovery](https://openid.net/specs/openid-connect-discovery-1_0.html) | Identity claim and metadata verification. Local sessions and tenant membership are application policy |
| [SAML Core](https://docs.oasis-open.org/security/saml/v2.0/saml-core-2.0-os.pdf), [SAML Profiles](https://docs.oasis-open.org/security/saml/v2.0/saml-profiles-2.0-os.pdf), [USENIX signature-analysis paper](https://www.usenix.org/conference/usenixsecurity12/technical-sessions/presentation/somorovsky) | Protocol constraints and defensive signed-element handling. The historical study does not establish current library vulnerability |
| [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html), [RFC 8705](https://www.rfc-editor.org/rfc/rfc8705.html), [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html) | Exchange and sender-constraint mechanics. The resource and issuer define authorization and revocation policy |
| [NIST SP 800-63C-4](https://pages.nist.gov/800-63-4/sp800-63c.html) | Federation assurance and trust agreements. The chapter's B2B2B sponsorship model is illustrative |

Independent review is pending. Test the configured providers, including multiple issuers, ways to start the browser flow, signing key rotation, and token sender binding.
