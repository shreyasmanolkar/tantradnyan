---
title: "Cryptographic Foundations of Identity"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent cryptography and implementation review pending"
---

[Master index](../README.md) · [Module 2](../02-principals/README.md)

# Module 3. Cryptographic Foundations of Identity

[Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

## 3.1 Asymmetric Cryptography & PKI

A public-key signature scheme generates a private signing key and a corresponding public verification key. A signature authenticates specified bytes relative to that public key. Its security goal is to make it impractical to produce a valid signature on a new message without access to the signing capability, even after observing signatures on other messages. The verifier needs a trusted key-to-identity binding and an application-specific interpretation of the signed bytes.

```text
(sk, pk) = KeyGen(secure randomness)
sig      = Sign(sk, message)
valid    = Verify(pk, message, sig)
```

A facility official can verify a fresh challenge signed by an issued smart card, then check whether the credential maps to an eligible person. A stamp on a previously copied form can authenticate the form's origin under the facility's procedures. It supplies no evidence that the current presenter signed a fresh request.

| Scheme | Mechanics | Deployment criteria and failure modes |
| --- | --- | --- |
| Ed25519 | An EdDSA variant over Edwards25519. The signer derives a per-message scalar from secret material and the message, forms a curve point, then combines that scalar and a transcript hash with the private scalar. Verification checks the corresponding public group relation | Fixed-size 64-byte signatures and deterministic signing under the standard profile. Check protocol support, strict point and scalar handling in the library, and hardware or compliance requirements |
| ECDSA | The signer derives a curve point from a per-message scalar and computes a signature pair from that point, the message digest, and private key. Verification recomputes a point using that pair and the public key | Common in existing PKI and hardware. Repeating or biasing ephemeral scalars can expose the signing key. Use vetted deterministic or approved random generation and match the protocol's signature encoding |
| RSA | A signature scheme encodes a message digest and applies the private RSA operation. Verification uses the public exponent and checks the encoded message. RSASSA-PSS uses randomized padding | Compare interoperability and key and signature size. Fix the allowed scheme and parameters by profile. Raw RSA lacks a secure application signature encoding |

[RFC 8032, EdDSA](https://www.rfc-editor.org/rfc/rfc8032.html), [FIPS 186-5, DSS (2023)](https://csrc.nist.gov/pubs/fips/186-5/final), [RFC 8017, PKCS #1 v2.2](https://www.rfc-editor.org/rfc/rfc8017.html)

A **public key infrastructure (PKI)** distributes and maintains trust in key bindings. An X.509 certificate carries a public key, names, issuer, serial number, validity interval, and extensions. A certificate authority (CA) signs that binding under an issuance policy. Trust starts from configured trust anchors. For an authenticated connection, the peer proves possession of the leaf private key within the handshake. A copied certificate lacks that capability.

```text
Configured trust anchor
   | verifies issuer signature and path constraints
   v
Intermediate CA certificate
   | verifies leaf issuer signature
   v
Leaf certificate -> expected name, key usage, validity, status
   |
   +--> leaf public key verifies fresh handshake proof
          |
          +--> local identity mapping and authorization
```

Use a verifier for the relevant protocol. Validate the path to an allowed anchor, CA and path constraints, critical extensions, time, suitable key usages, algorithm policy, and the expected name or workload identity. A mathematically valid chain to some trusted public root still may fall outside the workload's identity profile. In TLS, handshake signatures bind the exchange to a transcript. Authorization still checks the resulting principal against the operation. [RFC 5280 §§4–6, PKIX](https://www.rfc-editor.org/rfc/rfc5280.html), [RFC 8446 §4.4, TLS 1.3](https://www.rfc-editor.org/rfc/rfc8446.html#section-4.4)

| Status strategy | Mechanism | Constraints and recovery |
| --- | --- | --- |
| Certificate revocation list (CRL) | An authorized issuer signs a list containing revoked certificate serial numbers for its scope | Useful for distribution and disconnected checks. Validate signature, scope and freshness. Define the maximum age and what to do when updates stop |
| Online Certificate Status Protocol (OCSP) | An authorized responder signs status for a certificate identifier | Validate responder authorization, certificate binding and freshness. An unknown status or an unavailable responder needs explicit policy. A good status is a limited statement about revocation, so validate the certificate separately |
| Short-lived certificates | Limit the interval between issuance and expiry. Rotate based on validated identity | Reduces dependence on per-certificate status queries when the profile permits. Bound the issuance delay, clock skew, renewal failures, and lifetime of already-established connections |

At a facility, these correspond to a signed exclusion roster, a query to an authorized badge office, and a badge that expires at shift end. For a disconnected service, schedule trusted status and anchor updates and define the maximum time it can operate without them. For a compromised intermediate, trace which relying parties accept it, distribute the trust change, and replace affected credentials. For a leaf compromise, revoke or disable the binding and deal explicitly with connections already authenticated. Measure status-data age and elapsed time to rejection. [RFC 5280 §§5–6](https://www.rfc-editor.org/rfc/rfc5280.html), [RFC 6960 §§2, 3 and 4](https://www.rfc-editor.org/rfc/rfc6960.html)

## 3.2 Symmetric Cryptography & Key Derivation

Symmetric mechanisms depend on a shared secret. When multiple systems have the same authentication key, each can authenticate messages under that key. Choose independent purposes and boundaries before making keys available.

| Primitive | First principles | Physical analog | Implementation and limits |
| --- | --- | --- | --- |
| HMAC | A message authentication code uses two keyed hash passes. In schematic form, `H((K0 xor opad) || H((K0 xor ipad) || m))`, where `K0` is the normalized block-sized key | Offices holding the same controlled seal can verify and apply it | Use a vetted HMAC library and constant-time tag comparison. Authenticate canonical bytes with context and freshness when replay matters. Every verifier holding the key can issue a valid tag |
| AES-GCM | Authenticated encryption with associated data (AEAD). AES counter mode produces the encryption stream. GCM combines authentication over ciphertext and associated data with a key-dependent mask | A sealed pouch protects the contents and binds the visible route label to the seal | Guarantee nonce uniqueness under the same key across processes, restarts, and restores. Verify the tag before using plaintext. Use associated data for metadata that must remain visible and integrity-protected |
| HKDF | Extract computes a pseudorandom key from input material and optional salt. Expand uses that key with an `info` label and counters to derive the required output bytes | A custodian issues separately marked credentials from controlled master material | Use explicit domain labels and canonical context for purpose, protocol and direction. HKDF does not add entropy to a weak input. Use a password hashing function for human passwords |
| Argon2id | A password hashing function fills and mixes memory with tunable memory, time and parallelism. It combines data-independent and data-dependent access phases | Each offline guess requires work at a controlled inspection station | Use unique random salts. Store the algorithm version and parameters with the verifier. Benchmark latency and memory at expected concurrent load and rehash on successful login when policy changes |
| bcrypt | An older adaptive password hash whose work factor controls repeated Blowfish key setup | A legacy inspection station imposes a bounded processing cost per guess | Preserve existing verifier compatibility during migration. Check the library's handling of inputs beyond bcrypt's usual 72-byte limit, and avoid silent truncation in enrollment. Plan rehash after successful verification or a password reset |

A salt prevents equal passwords from producing the same stored verifier under normal unique-salt use and frustrates precomputation across accounts. It can be public. Password hashing makes guessing expensive after verifier theft. Online rate limiting and secure account recovery address different failure paths. Budget verification traffic so a surge cannot exhaust the host's memory. When hashes are stolen, assess password reset and session invalidation based on the exposure and verifier strength. [RFC 2104, HMAC](https://www.rfc-editor.org/rfc/rfc2104.html), [NIST SP 800-38D, GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final), [RFC 5869, HKDF](https://www.rfc-editor.org/rfc/rfc5869.html), [RFC 9106, Argon2](https://www.rfc-editor.org/rfc/rfc9106.html), [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

**Envelope encryption** uses a data encryption key (DEK) to encrypt data. A key encryption key (KEK), sometimes called a customer-managed key or CMK in a service's vocabulary, wraps the DEK. Key management services can control KEK access and record unwrap operations. Keeping the large payload outside the key service bounds traffic to that service.

```text
Data, metadata + DEK -> AEAD -> ciphertext, nonce, tag
                 DEK -> KMS wrap under KEK -> wrapped DEK
Store -> ciphertext, nonce, tag, wrapped DEK, key version, metadata
Read  -> authorize -> KMS unwrap -> verify AEAD with expected metadata
```

Think of a sealed record container with a local key kept inside a separate custodian's controlled locker. In software, bind the ciphertext to canonical tenant, object, and schema metadata through associated data. Where supported, also bind key wrapping to an explicit context. When reading the record, get the expected metadata from a trusted source. Rewrapping a DEK can migrate KEKs without rewriting ciphertext. If you suspect that someone obtained the data encryption key (DEK), create a new DEK and re-encrypt the data you still control. Keep old KEK versions until migration and backup recovery checks pass. Disable or retire them under an explicit retention process. Test that reading an encrypted record under the wrong tenant context fails and that a key service outage stops controlled decryption. Track key unwrap failures and outdated key versions. Record which backups you have successfully restored in tests. [Google Cloud KMS, Envelope Encryption](https://docs.cloud.google.com/kms/docs/envelope-encryption)

## 3.3 Hardware Roots of Trust

A root of trust is a component whose integrity or behavior the system assumes for a particular security property. Place authorization around every permitted use of a protected key. A non-exportable key can remain inside hardware while an authorized process requests signatures from it.

| Component | Mechanism and physical analog | Software integration and failure boundary |
| --- | --- | --- |
| TPM | Fixed functionality protects keys and records measurements in platform configuration registers (PCRs). A quote signs selected PCR evidence and fresh challenge data with an attestation key. Like a device-bound custody record | Verify key provenance, nonce, measurement claims and reference policy. Replay the event log against PCR values if used. A matching boot measurement speaks to the measured state, with limited visibility into subsequent runtime compromise |
| HSM | A hardware security module keeps sensitive keys within a defined module boundary and exposes permitted operations. Like a guarded signing station | Use key-purpose controls, separate administrative authority, backup and recovery policies, and operation logs. Review the specific FIPS 140-3 module validation, version, operational environment and approved mode when required. A validated module still relies on its callers and configuration |
| PIV / CAC smart card | A card carries identity credentials and can perform supported private-key operations. Applicable mechanisms may require PIN activation. Like a badge with a protected signing capability | Validate the card's certificate profile, path, freshness, and allowed mechanism. Map identity to current authority. Define lost-card response and alternate credential enrollment |
| Secure enclave | A protected execution environment isolates selected code or secrets from parts of the host. Some products support attestation or protected key use. Like a restricted work cell inside a larger facility | Read the specific platform's trust and attestation claims. Bind fresh evidence to the target instance or key and verify code identity or platform state where supported. Analyze untrusted inputs, rollback, exposed interfaces, side channels, and software updates |

[TCG TPM 2.0 Library](https://trustedcomputinggroup.org/resource/tpm-library-specification/), [FIPS 140-3](https://csrc.nist.gov/pubs/fips/140-3/final), [NIST Cryptographic Module Validation Program](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 201-3, PIV](https://csrc.nist.gov/pubs/fips/201-3/final), [DoD CAC Security](https://www.cac.mil/Common-Access-Card/CAC-Security/), [Apple Platform Security, Secure Enclave](https://support.apple.com/guide/security/secure-enclave-sec59b0b31ff/web), [RFC 9334, RATS](https://www.rfc-editor.org/rfc/rfc9334.html)

A workload can generate a hardware-bound key and request enrollment. The issuer sends a nonce, verifies platform evidence tied to the request and key, then issues a credential for the enrolled identity. The receiver checks later proof of possession under the enrolled key. The security claim depends on the evidence profile and actual key binding. A signing service might use an HSM for issuer keys and a TPM for node keys, with each protecting a different part of the chain. Test revoked hardware, a changed measurement, a policy-authorized software update, and loss of the primary module. Track enrollment rejection causes, signing latency, and recovery time after failover.

## 3.4 Cryptographic Token Formats

A token carries claims or refers to a server-side record. Define the issuer, audience, token purpose, lifetime, and how the receiver proves possession when replay matters. A **bearer token** authorizes presentation by its holder under the token profile. A **sender-constrained token** requires additional evidence tied to a key. Formats and transport profiles address separate concerns.

| Format | Structure and mechanics | Physical analog | Deployment trade-offs |
| --- | --- | --- | --- |
| JWT protected by JWS | Compact form has encoded protected header, claims payload, and signature or MAC. Encoded claims remain readable | A readable authorization form with an issuer's seal | Distributed verification with a public signing key, or shared issuance power with a MAC key. Validate token type, issuer, intended recipient, time bounds and required claims |
| JWT protected by JWE | Compact form carries protected header, encrypted-key segment (which can be empty in some modes), IV, ciphertext, and tag. Recipient decrypts and verifies | An addressed protected pouch with a sealed document inside | Adds confidentiality and key-management cost. In a public-key encryption profile, anyone with the encryption public key may construct a ciphertext, so authenticate issuer claims separately when needed, for example with an inner signed token |
| PASETO | A version and purpose select the cryptographic suite. `public` uses signatures, and `local` uses shared-key authenticated encryption. Payloads can have an optional cleartext footer with authenticated integrity | Distinct sealed forms for public inspection and private office use | Reduces algorithm selection ambiguity. Enforce the expected version and purpose, key routing, and application claim policy. Confirm library and ecosystem compatibility |
| Macaroon | A bearer credential starts with a keyed tag. Each appended caveat is folded into the tag using the preceding tag as key. First-party caveats constrain use. Third-party caveats can require a bound discharge credential | A chain of added custody restrictions, with independent endorsements when required | Supports offline narrowing by a holder. A verifier needs the relevant shared root or derived verification key, interprets every caveat, and rejects an unrecognized mandatory condition |
| Biscuit | A bearer token carries an authority block and appendable signed blocks. A chain of signatures supports public verification. Constrained Datalog facts, rules, and checks combine token and authorizer policy | Each transfer can add restrictions to the conditions already attached to a parcel | Supports offline attenuation with public verification. Respect fact origins and trust scopes. Bound rule evaluation and ensure each token check and required local policy passes |
| Opaque reference | A high-entropy value indexes server-side state. Local lookup or authenticated introspection returns current status and permitted metadata | A claim check whose entry is read from the current register | Central disablement can be fast with fresh lookups. The lookup adds latency and a dependency. Caching sets a stale-use bound. Protect handles as credentials |

[RFC 7515, JWS](https://www.rfc-editor.org/rfc/rfc7515.html), [RFC 7516, JWE](https://www.rfc-editor.org/rfc/rfc7516.html), [RFC 7519, JWT](https://www.rfc-editor.org/rfc/rfc7519.html), [PASETO specification](https://github.com/paseto-standard/paseto-spec), [Macaroons paper (2014)](https://research.google/pubs/macaroons-cookies-with-contextual-caveats-for-decentralized-authorization-in-the-cloud/), [Eclipse Biscuit specification](https://doc.biscuitsec.org/reference/specifications), [RFC 7662, Token Introspection](https://www.rfc-editor.org/rfc/rfc7662.html)

**Token verification profile.** Configure the expected token kind, issuer, algorithms and key source per receiver. Under a signed-access-token profile, reject `alg: none` and bind each key to its intended algorithm and purpose. Algorithm confusion occurs when a verifier interprets trusted key material under an unintended algorithm or accepts an unintended token type. An incoming key identifier is a lookup hint within an allowed key set. Limit refreshes for unknown identifiers, and require preconfigured trust for sources of keys. Apply mutually exclusive validation rules to different token kinds and validate all layers of nested JOSE. After cryptographic validation, enforce the profile's claim requirements and current resource policy. [RFC 8725 §§2–3, JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725.html)

A signed token can arrive after a membership changes. Local verification can establish the issuer's earlier statement until expiration under its validation rules. Tighter revocation requires fresh information such as introspection, a live grant query, or an enforced revocation epoch. Proof of possession reduces the usefulness of a copied token, with residual risk if the corresponding key or an authorized signer is compromised. Offline attenuation narrows a derived token. An earlier, broader token remains usable under its original conditions until it expires or is revoked.

### Worked example — authenticate the export agent and authorize R7

Assume use of a JWT access token under the signed profile in RFC 9068, issued for the Export API through an exchange. The system adopts OAuth mutual TLS certificate-bound access tokens and validates the peer certificate at the service's trust boundary. All timestamps, audiences, and keys below are conceptual inputs. Production verification belongs in maintained protocol libraries. [RFC 9068, JWT Profile for OAuth 2.0 Access Tokens](https://www.rfc-editor.org/rfc/rfc9068.html), [RFC 8705, OAuth Mutual TLS](https://www.rfc-editor.org/rfc/rfc8705.html)

```text
Agent == authenticated TLS channel ==> Export API
Agent -- request + access token -----> Export API
Issuer key verifies token signature -> validated token claims
Peer certificate + TLS possession ---> compare certificate binding in token
Tenant, record + approval store ----> current policy and deduplicated effect
```

1. At issuance, establish the workload binding, evaluate the task grant, and bind the issued token to the requester's certificate as specified by the profile. Record the subject, actor, audience, and expiry. Keep the issuer's signing key and the agent's authentication key separate.
2. At receipt, validate the TLS peer and the access token independently. Check the token's certificate confirmation against the verified client certificate. If a trusted proxy terminates TLS, protect identity propagation to the receiver and reject client-controlled peer identity headers.
3. Resolve the tenant, record version, destination and live subject–actor policy. Evaluate the approval record independently. Certificate-bound access tokens bind the token to a client certificate. The application binds approval to the operation payload.
4. Perform the controlled export and verify the decision and effect records from Module 1. Report categorized errors internally without exposing raw credentials or unnecessary policy details.

| Variation | Expected result |
| --- | --- |
| Valid token and bound TLS peer, current grant and approval | One controlled export |
| Copy of token presented using an unrelated peer certificate | Denied by certificate confirmation |
| Trusted issuer and valid signature with a different audience | Denied by profile validation |
| Valid certificate and token after membership is removed | Denied by the live policy check |
| Known certificate with expired status evidence where freshness is required | Denied under the configured status policy |
| Issuer rotates signing keys | New tokens verify after key publication. Existing tokens verify during planned overlap if still valid |
| Issuer key is compromised | Withdraw acceptance for that key as an incident action and re-establish trust. Expected validity overlap applies only to planned rotation |

For high-volume internal APIs, local verification reduces routine calls to the issuer. Operate key distribution, overlap, clocks, and expiry as measurable dependencies. For a sensitive emergency control that requires a tighter stop time, use fresh status or live authorization at the enforcement point and test it during partitions. Diagnose denials by stage: handshake, key selection, cryptographic validation, claim validation, sender binding, or live policy. An incident rehearsal should measure how long every receiver continues accepting a withdrawn key and how long active connections and queued jobs continue.

> **Anti-patterns.** Trusting decoded claims before verification, sharing token signing keys with consumers that only need to verify, assuming encryption authenticates the issuer, reusing AEAD nonces under one key, and storing plaintext tokens in logs each defeat a specific trust boundary.

[Continue to Module 4](../04-authentication/README.md)
