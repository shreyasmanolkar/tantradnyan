---
title: "Federation and token exchange contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Federation and token exchange contracts

[Module 5](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Data model and callback ownership

| Relation | Key and binding | Runtime contract |
| --- | --- | --- |
| Federation connection | Tenant and connection ID, protocol, approved issuer or entity ID, client ID or SP entity ID, endpoints and key configuration | Tenant administrators cannot cause unmanaged outbound metadata requests. Changes are audited and take effect under a configuration revision |
| Browser transaction | Random state handle, initiating session, connection and revision, redirect URI, nonce, protected PKCE verifier, expiry | Bind to the browser, consume once, pin issuer, and compare the requested tenant on return |
| Federated binding | Connection namespace plus verified subject identifier | Bind to internal principal. Treat contact claims as attributes. Link independent accounts only through an authorized procedure |
| Replay marker | Issuer context plus assertion or proof ID, with bounded expiry | Reserve atomically where the profile requires reuse detection. Align retention with the acceptance period |
| Tenant sponsorship | Tenant, sponsor organization and external organization or principal | Store validity, allowed operations, status and owner. Query current membership and sponsorship before protected effects |

```text
OIDC callback:
    reserve pending transaction from matching browser session
    validate returned issuer under the configured mix-up defense
    redeem code at pinned token endpoint with stored PKCE verifier
    validate ID token under pinned issuer and client profile
    resolve local subject binding and current tenant membership
    consume transaction, rotate local session, record outcome

SAML ACS:
    select authorized connection through pinned request context or ACS route
    validate protocol profile and consume only verified assertions
    check recipient, audience, time, issuer and request correlation as applicable
    reserve assertion replay marker before creating session
    resolve local subject binding and membership
```

A callback can fail after remote redemption succeeds. In that case expire or close the old login transaction and initiate a new one with fresh state. Keep only a validated local post-login destination. Apply signed metadata or an authenticated out-of-band configuration process for SAML rollovers. For OIDC, publish new keys before using them. Check that verifiers refresh their keys. Test how the service handles many requests with unknown key IDs. [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [OIDC Discovery](https://openid.net/specs/openid-connect-discovery-1_0.html), [SAML Profiles](https://docs.oasis-open.org/security/saml/v2.0/saml-profiles-2.0-os.pdf)

## Exchanging delegated authority

```text
POST /token
  grant_type = urn:ietf:params:oauth:grant-type:token-exchange
  subject_token_type = urn:ietf:params:oauth:token-type:access_token
  subject_token = <validated subject credential sent to AS>
  resource = https://records.example/exports
  scope = record.export
  client authentication = configured actor mechanism

POST /tenants/T1/records/R7/exports
  credential = exchanged access token
  sender proof = applicable DPoP proof or bound TLS certificate
  body = approval ID, record version, destination
```

These are schematic form fields and request arguments. Encode them with protocol-compliant tooling. The AS derives or validates the actor from its client and input-token profile and binds the output token to the configured recipient and key. The resource verifies its own audience and worker binding, then resolves a trusted task grant for the exact resource and destination. A scope string alone supplies neither object binding nor approval. Use an allowlist of valid issuer, actor, audience and scope transitions. An AS can decline an exchange when the caller requests an unsupported transition. [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html)

For DPoP, define where the service obtains the externally observed request URI and which proxy headers are trusted. Validate proof age and nonce policy and align replay-key storage with service replicas. For certificate binding, compare the confirmation thumbprint to the certificate verified for the actual connection. Keep access tokens and DPoP proofs out of logs. [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html), [RFC 8705](https://www.rfc-editor.org/rfc/rfc8705.html)

## Interoperability acceptance scenarios

Exercise browser cancellation, redirect mismatch, a callback for another tenant, expired code, replayed SAML assertion, wrong SAML audience, unknown issuer key during rollout, repeated DPoP proof, and a valid bearer token where sender constraint is mandatory. After every failure assert zero created local sessions or zero protected effects, as applicable. Check that correlation IDs appear across boundary logs without the credentials themselves. During connection disablement, measure the stop time for new sessions and existing task execution separately.
