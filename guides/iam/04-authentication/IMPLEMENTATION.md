---
title: "Authentication service contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Authentication service contracts

[Module 4](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Persist the ceremony and the resulting assurance separately

| Record | Key fields | Write and retention boundaries |
| --- | --- | --- |
| Pending WebAuthn ceremony | Random challenge reference, operation, expected origin and RP ID, initiating session, optional principal, UV requirement, expiry | Create server-side. Consume at most once on successful verification and invalidate on session replacement. Expire unused transactions promptly |
| Registered credential | RP ID, credential ID, subject, user handle, public key, status, algorithm, counter and relevant backup or attestation properties | Bind only from a verified registration. Use a unique key over the RP and credential ID. Retain minimal provenance necessary for assurance decisions |
| Auth event | Principal, credential reference, original event time, methods, mapped class, policy version | Write on successful verification. If session issuance follows, bind the event to that principal and session |
| Pending step-up | Session and principal, operation digest, required class, maximum age and expiry | Invalidate on account switch, expired intent or changed parameters. Bind the completed event before retrying authorization |
| Workload credential state | Expected peer ID, trust domain, bundle revision, validity and refresh health | Rotate trust and credentials through approved distribution. Watch expiry and compare the actual presented peer at the service |

```text
POST /auth/webauthn/options -> save pending ceremony -> browser receives options
POST /auth/webauthn/finish  -> load pending ceremony
                            -> verify with WebAuthn library
                            -> atomically consume challenge and record auth event
                            -> create or rotate authenticated session
POST /exports               -> check event class and age, then access policy
```

For account-first login, reject a returned credential that belongs to another principal even when its signature verifies. For discoverable login, map the credential and user handle to the same enrolled subject. When validating a response, compare against the original ceremony, including any UV requirement, before session issuance. If two valid responses arrive at once, consume the challenge only if it is unused and has yet to expire. Record outcome categories and timing. Exclude challenge values, biometric data, and reusable credentials. [WebAuthn Level 3 §§6–7](https://www.w3.org/TR/webauthn-3/)

## Set an explicit operating profile

```yaml
human_export:
  rp_id: records.example
  allowed_origins: [https://records.example]
  require_user_verification: true
  authenticator_acceptance: organization-managed-policy
  maximum_authentication_age_seconds: 300
worker_export:
  expected_peer: spiffe://prod.example/export-worker
  trust_bundle: prod-workloads
  client_certificate_required: true
```

These values describe a policy contract. Implement them with the actual protocol libraries and identity platform. Define whether recovery can satisfy this class or only restore access to enrollment. At the TLS boundary, ensure forwarded peer evidence is available only over an authenticated trusted hop. Drain or reauthorize existing connections when the workload identity is terminated. Test trust bundle overlap and credential reload under active traffic. [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html), [SPIRE Concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/)

## Checks for isolated deployments

Before disconnecting a site, provision local trust anchors, directory and KDC redundancy, controlled time references, service principal keytabs and signed status distribution. Record tolerable outage windows per relying service. Verify LDAP bind protection, RADIUS NAS identity and EAP peer validation in the selected deployment. Test credential renewal and an already-authenticated session during partition. Check which operations stop at expiry and which still use local authorization facts. Rotate local service keys through a bounded overlap and confirm that a restored replica does not revive retired bindings. Treat recovery of the issuer and restoration of access policy as separate checks.
