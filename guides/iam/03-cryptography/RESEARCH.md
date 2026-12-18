---
title: "Cryptography evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Cryptography evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032.html), [FIPS 186-5](https://csrc.nist.gov/pubs/fips/186-5/final), [RFC 8017](https://www.rfc-editor.org/rfc/rfc8017.html) | Signature constructions and profiles. Algorithm selection depends on the protocol and supported cryptographic module |
| [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280.html), [RFC 6960](https://www.rfc-editor.org/rfc/rfc6960.html), [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html) | Path, status, and TLS handshake verification. The deployment controls revocation and active sessions |
| [SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final), [RFC 5869](https://www.rfc-editor.org/rfc/rfc5869.html), [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.html) | GCM, HKDF, Argon2. The documentation specifies invariants and sources for parameter selection |
| [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html), [RFC 8705](https://www.rfc-editor.org/rfc/rfc8705.html), [RFC 9068](https://www.rfc-editor.org/rfc/rfc9068.html) | Safe JWT processing, mTLS confirmation, and JWT access-token profile. The local YAML expresses intent and needs adaptation to actual verifier configuration |
| [PASETO specification](https://github.com/paseto-standard/paseto-spec), [Macaroons paper](https://research.google/pubs/macaroons-cookies-with-contextual-caveats-for-decentralized-authorization-in-the-cloud/), [Biscuit specification](https://doc.biscuitsec.org/reference/specifications) | Format-specific cryptographic protection and attenuation. Library support and interoperability require release-specific testing |

A reviewer should confirm cryptographic profiles against actual dependency versions, hardware modules, and key policies. The lab checks authorization after the trust boundary. The integration exercises are pending.
