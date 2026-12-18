---
title: "Verifier profiles and key operations"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Verifier profiles and key operations

[Module 3](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Define a verifier profile before parsing tokens

An endpoint needs a fixed interpretation for evidence. Use an operator-controlled configuration along these lines. Field names describe a contract, with values chosen for this example.

```yaml
profile: records-export-access-v1
issuer: https://issuer.example
audience: https://records.example/exports
token_type: at+jwt
issuer_keys: records-issuer-pinned-configuration
signature_algorithms: [ES256]
require_certificate_confirmation: true
maximum_token_lifetime_seconds: 300
allowed_clock_error_seconds: 15
delegated_actor_required: true
```

Keep key refresh tied to approved issuer metadata and bounded network operations. Unknown keys may trigger a coalesced refresh subject to rate and retry limits. A valid signature and exact issuer/audience comparison must come before treating fields as established facts. Limit message size and parsing work. Use a library with unambiguous parsing behavior including rejection of duplicate claim names if that is your chosen profile. Match wire encodings to the profile. For example, ECDSA signature formatting can differ between JOSE and certificate signatures. [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html), [RFC 9068](https://www.rfc-editor.org/rfc/rfc9068.html), [RFC 7518 §3.4](https://www.rfc-editor.org/rfc/rfc7518.html#section-3.4)

```text
verify(request, endpoint_profile):
    obtain validated client certificate from trusted TLS boundary
    parse within size limits as the expected token format
    select key from configured issuer and enforce its permitted algorithm
    verify cryptographic protection using the protocol library
    validate required profile claims, type, issuer, audience and time bounds
    verify confirmation against the peer certificate
    resolve subject, actor and task through trusted namespaces
    return evidence for current authorization
```

Use monotonic elapsed time for process budgets and trusted wall time for claims that express absolute timestamps. Across hosts, clock disagreement affects which credentials are accepted near boundaries. Document the inclusive or exclusive comparison at each boundary and monitor offset. In the example profile, a 300-second issuance lifetime plus verifier leeway can allow use past nominal expiration. Earlier termination depends on the release path's live checks and their own consistency window.

## Key inventory and rotation

| Key class | Custody and purpose | Planned rollover | Compromise action |
| --- | --- | --- | --- |
| Issuer signing key | Restricted signer. Verifiers use trusted public keys | Publish the new verification key before issuing with it. Retain old verification material across old-token lifetime, leeway and distribution delays | Stop signing and withdraw trust in the compromised key. Identify which verifiers still cache acceptance |
| Workload private key | Workload identity system and approved hardware or protected runtime | Renew certificate before expiry. Obtain newly bound tokens when changing peer certificate | Quarantine the workload, revoke credential or enrollment binding, and terminate still-authorized channels where required |
| KEK | Managed wrapping system with narrowly assigned unwrap authority | Rewrap DEKs and retain required key versions for recovery until migration is confirmed | Revoke exposed unwrap access and assess which DEKs may have been exposed. Rotate data keys as required |
| DEK | Short-lived application custody during authorized encryption or decryption | Rotate according to nonce, volume and retention limits. Store the key version reference alongside ciphertext | Re-encrypt retained data under fresh keys and account for already exposed copies |

Record owner, identifier, algorithm, allowed uses, trust domain, lifecycle state, activation and retirement dates, and recovery dependency. Trace expansion from trust anchor to affected workloads or datasets. An HSM outage can stop key use while leaving trust intact. A compromise requires changing what verifiers trust. Keep the two incident procedures distinct. [NIST SP 800-57 Part 1 Rev. 5 (2020)](https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final)

## Encrypted record contract

Store a schema version, ciphertext, nonce, authentication tag, wrapped DEK and KEK identifier. For a high-value export, make the protected context an ordered tuple containing a domain label, tenant, record ID, and version. Use deterministic encoding for those fields. Retain the exact encoded format by version so restores can verify legacy records. Pass the context as AEAD associated data. When reading, construct the expected context from the authorized request and trusted metadata before verifying. If a counter supplies nonces, protect its allocation through crashes, replication and restore. A simple alternative for small independent objects is to generate a fresh DEK for each encryption and never perform a second encryption under that DEK. Check the chosen library's nonce and tag requirements. [NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final), [RFC 8949 §4.2](https://www.rfc-editor.org/rfc/rfc8949.html#section-4.2)

## Deployment verification

| Exercise | Expected observation | Evidence to preserve |
| --- | --- | --- |
| Mismatched token purpose or audience | Request terminates before mapping claims to authority | Profile, reason code and issuer key reference |
| Peer certificate replaced while presenting the same bound token | Request fails confirmation | Trusted peer reference and binding mismatch code |
| Signing rollover while caches disagree | Expected old and new tokens verify during planned overlap | Key publication time, verifier cache age, first new signature acceptance |
| Emergency withdrawal during partition | Affected verifiers either receive withdrawal or hit their configured stale-evidence behavior | Last acceptance by region and connection lifetime |
| Restore encrypted record with wrong tenant context | Tag check fails, or unwrap is denied first | Record version and mismatch stage without plaintext or keys |
| Restore backup after KEK migration | A representative retained backup decrypts under the approved recovery procedure | Backup version, key availability and measured recovery time |
| Bad platform measurement or stale challenge | Enrollment is denied | Attestation profile, freshness window and policy decision |

These exercises require an integrated issuer, TLS boundary, verifier, and key service. The repository's acceptance model begins after those verifications. For the distinction between exercised behaviors and deployment checks, see the [review record](../REVIEW.md).
