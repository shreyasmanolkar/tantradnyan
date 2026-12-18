---
title: "Lab 1 — Cryptographic Identity, Signatures & Phishing-Resistant AuthN"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 1 — Cryptographic Identity, Signatures & Phishing-Resistant AuthN

[Lab index](README.md) · [Cryptography](../03-cryptography/README.md) · [Authentication](../04-authentication/README.md) · [Federation](../05-federation/README.md)

## 1. Goal

Build a records-desk authentication service that converts fresh Ed25519 proof of possession into a server-side session and then a short-lived signed assertion for one internal API. Distinguish the credential's public-key binding, the proof transcript, TLS server identity, OAuth code redemption and the resource's authorization decision. In the browser extension, a WebAuthn RP verifies an origin-bound ceremony under its configured authenticator policy.

## 2. Scenario and threat model

Ada enrolls one credential for the records desk. The browser-facing service can issue a token with limited authority for the records API. Reject a copied proof after the service uses the challenge. When redeeming a code, check the matching verifier and the binding to the client. The API accepts a token only if its issuer, type, audience, and session meet the API’s requirements. Assume an untrusted caller can submit arbitrary request fields. Trusted enrollment, custody of the issuer key and authenticated internal transport are explicit dependencies. The loopback exercise uses a software key and simulates application binding with a fixed transcript. Its origin string supplies no browser enforcement.

## 3. Design and build requirements

```text
fixture authenticator -> proof service -> opaque edge session
                                      -> authorization code + PKCE binding
edge client -> token endpoint -> short-lived EdDSA token -> internal API
browser extension -> validated RP ceremony -> same session boundary
```

Start with [server.mjs](../../../playground/iam/labs/01-proof/server.mjs) and read the [HTTP runner](../../../playground/iam/labs/01-proof/check.mjs). Implement the handlers in this order:

1. Enroll a public key against Ada through a trusted workflow. Generate challenges with the CSPRNG. Store each challenge with its identifier, bound RP/origin, account or ceremony context and exclusive expiry.
2. Sign a domain-separated, unambiguous transcript. Look up the expected data on the server and verify with the enrolled key. Consume the challenge atomically before creating the opaque session. The sample serializes the in-memory transition in one process.
3. Implement the edge session with an opaque 256-bit handle and a server-side digest-indexed row. Rotate it on authentication or scope changes. On the browser integration path, send it in a scoped secure cookie and add CSRF protection. Return the raw handle only to the benchmark client in the supplied standalone exercise.
4. Bind codes to one registered client, exact redirect URI, session, expiry, and S256 PKCE challenge. Store a client-side transaction with unpredictable state, verifier and expected issuer for a browser redirect integration. Consume the code on successful redemption. The loopback routes implement code redemption mechanics without implementing the OAuth redirect, consent, metadata and client registration protocol.
5. Sign internal tokens with a separate issuer key. Fix the profile and check intended audience, type, issuer, time and session status. Use a maintained JOSE implementation in a general-purpose integration. The executable profile uses a single fixed protected-header representation.

| Table | Key and critical fields |
| --- | --- |
| Credential | RP and credential ID, principal, public key, type, status, enrolled provenance |
| Challenge | ID, nonce or nonce digest, session or login transaction, origin/RP, expiry, consumed time |
| Session | Handle digest, principal, auth event, assurance, absolute/idle expiry, revoked state |
| Code | Code digest, client, redirect, session, S256 challenge, expiry, consumed time |

For the real WebAuthn extension, implement separate registration and assertion endpoints using a maintained WebAuthn server verifier. Store the credential ID, validated public key, user handle and attestation status from approved enrollment. On assertion, verify type, challenge, exact origin, RP ID hash, required UP and UV, user handle mapping and signature over authenticator data plus the client-data hash. Require an attestation policy and supported authenticator provenance if hardware binding is a requirement. Device-bound and synchronized credentials have different custody properties. Mark the challenge consumed in the same transaction as the session write. [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/)

Serve the browser flow behind TLS. Set up a local trust root and leaf with the intended host in its SAN for an isolated test domain. Configure the TLS verifier to build the certificate path to the configured anchor and verify the expected service name, dates, usages and intermediate constraints. Display the resulting peer identity separately from Ada's passkey identity. Never add your lab CA to a shared trust store. [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280.html), [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html)

## 4. Design problem

Review this proposed interface: “the validation service returns decoded claims, and the gateway validates signature, token purpose and expiry when needed.” Before reading the reference, draw the path from incoming bytes to resource access. Mark which statement each consumer is entitled to treat as verified, and which component must enforce the signed profile before any access decision. Identify the missing guarantee if one consumer routes on claims before verification, and if two workers consume the same successful challenge independently.

## 5. Verification cases

Run `node playground/iam/labs/01-proof/check.mjs` from the repository root. Expect seven checks. The runner makes actual requests to a local HTTP service on an ephemeral port. Concurrent submission of the same valid proof must yield exactly one success. The runner also checks mismatched PKCE binding, one-time code use, time expiry and logout while a second JWT is still live.

For the browser integration, use fixtures for a wrong RP, origin, expired challenge, missing required UV and a mismatched user handle. Assert zero session writes on any rejected ceremony. For TLS use a test leaf for an unrelated hostname and an untrusted certificate chain. The browser or client must refuse the request before sending credentials. Complete one real authenticator enrollment and assertion as a positive control. These integration checks were not run in this workspace.

## 6. Reference solution and hardening checks

- Expose verified identity only from the closed verification boundary. Separate decoded data from trusted claims in types and interfaces.
- Bind every ceremony and code to its original transaction, and serialize consumption across pods with a conditional write or transaction.
- Keep issuer and authenticator keys separate. Use standard TLS and browser verification with explicit trust stores and hardware requirements.
- Apply rate limits by source and account, secure browser session cookies and use protected internal transport. Add durable bounded session storage, key rotation, monitoring and controlled recovery before production use.
- The reference runs in a single Node process with no npm dependencies. It demonstrates protocol primitives. Browser FIDO2, production JOSE, and a complete OAuth 2.1-compatible flow belong to the integration tasks above.
