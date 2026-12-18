---
title: "Authentication (AuthN) Mechanics & Factors"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review and interoperability exercises pending"
---

[Master index](../README.md) · [Module 3](../03-cryptography/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

# Module 4. Authentication (AuthN) Mechanics & Factors

Given a public key, a password verifier, or a trusted ticket issuer, how does a service decide who controls a request? This module assumes you can distinguish identity, credentials, and grants, and can follow a signed-message exchange. It traces authentication from enrollment through verification, session creation, and step-up. Federation and API delegation follow in Module 5.

## 4.1 The Authentication Factors

A verifier takes a claimed identity or a credential identifier, evidence of control, and an enrollment binding. It returns a principal and assurance evidence. The decision is scoped to the verifier, protocol, and event. In the access equation it supplies evidence for subject and context. The resource still needs an authorization check.

| Evidence | Theory and mechanics | Secure records facility analog | Software and failure boundary |
| --- | --- | --- | --- |
| Knowledge | The claimant supplies a value previously associated with them. Guessability and reuse affect strength | A custodian memorizes an activation code | A server may verify a password against a salted password hash. A device PIN can instead activate a local key under an attempt limit. Protect server-side login and recovery independently |
| Possession | The claimant demonstrates control of a credential or device, typically by using protected secret material | An entrant operates an issued badge at a reader | A private key signs a fresh challenge, or a device produces an OTP from a shared seed. A valid OTP can be relayed in real time. Sender and verifier binding distinguish the properties of different possession mechanisms |
| Inherence | A sensor compares a sample to a template within a tolerance. False matches and false rejections remain possible | A supervised reader compares a live sample to an enrolled template | A local biometric can unlock an authenticator. The server receives assurance from the authenticator rather than the biometric sample. Plan alternatives for sensor failure and user accessibility |
| Behavioral or environmental signals | Observations update confidence in a session or operation and can trigger a control | A guard asks for additional verification when an entrant deviates from an expected procedure | Device posture, network reputation and velocity can prompt step-up, a hold, or suspension. Establish provenance and expiry. Evaluate false positives and collect only the signals needed for policy |

Two passwords are two knowledge checks. A hardware key activated locally by PIN or a biometric can represent more than one factor under a supported assurance profile. Determine assurance from the enrollment, protocol, authenticator and recovery rules together. A browser flag or a label such as “MFA” has meaning only under that profile. Evaluate whether losing one platform account can recover or replace credentials across several systems. [NIST SP 800-63B-4, Authentication and Authenticator Management](https://pages.nist.gov/800-63-4/sp800-63b.html)

```text
Enroll and bind authenticator -> request proof -> verify fresh evidence
            ^                           |                |
            |                           v                v
 recovery and replacement       rate-limit failures  issue session
                                                     record method,
                                                     time and context
```

Protect authenticator registration and recovery as sensitive operations. Before binding an additional credential, verify an existing credential or use the approved recovery procedure. Notify the account holder, record the credential's provenance, and provide a way to retire it. Distinguish session revocation from credential revocation. A removed credential should fail future authentications, and the incident policy determines what happens to sessions already established.

## 4.2 Phishing-Resistant Cryptography (FIDO2 / WebAuthn / Passkeys)

WebAuthn defines the relying party (RP) interface and ceremony. CTAP defines communication between a client platform and a compatible external authenticator. Passkeys are FIDO credentials used for sign-in, with deployments supporting device-bound credentials or credentials synchronized through a provider. The RP stores public-key material and a credential binding. User verification happens within the authenticator or platform according to its profile. [WebAuthn Level 3, W3C Recommendation, August 2026](https://www.w3.org/TR/webauthn-3/), [FIDO Alliance specifications](https://fidoalliance.org/specifications/)

The physical analog is a smart badge that answers a fresh challenge through an approved reader assigned to a particular facility. The reader checks the badge assignment and, where required, asks the holder to unlock the badge. A reader for a different facility cannot ask for the same facility-bound credential under the genuine reader interface.

```text
Registration
RP -> Browser            : challenge, RP ID, user handle, credential policy
Browser -> Authenticator : make credential for RP ID, client-data hash
Authenticator -> Browser : credential ID, public key, authenticator data,
                           attestation statement as applicable
Browser -> RP            : registration response and client data
RP                       : validate ceremony and bind key to principal

Authentication
RP -> Browser            : fresh challenge, RP ID, UV policy, optional allow list
Browser -> Authenticator : get assertion for RP ID and client-data hash
Authenticator -> Browser : authenticator data, signature, credential reference
Browser -> RP            : assertion and original client data
RP                       : verify challenge, origin, RP hash, flags, key and sig
```

The authenticator signs the concatenation of authenticator data and the SHA-256 hash of the serialized client data in an assertion. The authenticator data includes the RP ID hash and flags. Client data includes the challenge, ceremony type and origin. The client enforces which RP ID the calling origin may use under the WebAuthn rules. The RP checks the expected origin explicitly and validates applicable cross-origin context. RP ID is a domain identifier, while origin includes scheme, host and port. A shared parent RP ID can allow multiple origins to use credentials under that ID, which makes related application origin ownership a security dependency. [WebAuthn Level 3 §§5–7](https://www.w3.org/TR/webauthn-3/)

**User presence (UP)** records a presence gesture. **User verification (UV)** reports that the authenticator verified the user under its verification mechanism. A resource requiring verified user interaction needs a policy that requires UV, checks the returned UV flag, and defines acceptable credential provenance. Enrollment **attestation** can report authenticator characteristics and provenance when the RP validates a supported attestation format and trust chain. Attestation decisions balance device controls, privacy, and supported hardware. It supplies evidence about a credential's creation environment, with account binding and authorization handled separately.

| Choice | Mechanics | Operational consequences |
| --- | --- | --- |
| Discoverable credential, historically called resident | The authenticator can find a credential for the RP without an RP-provided credential allow list | Supports an account selection flow. Validate returned user handle and credential mapping before identifying the session principal |
| Non-discoverable credential | The RP supplies candidate credential IDs after identifying the account | Supports account-first sign-in. Use equivalent discovery responses where account existence is sensitive |
| Device-bound credential | Key use stays bound according to the device and credential profile | Useful where hardware and provenance constraints are strict. Enrollment of a replacement and spare authenticators become critical |
| Synced credential | A provider can make credential usability available on other enrolled devices | Can reduce lockouts. Evaluate sync account recovery, device enrollment and backup eligibility under the chosen assurance policy |

Record signature-counter observations where the authenticator supports them. Counter behavior varies, including authenticators that report zero and cases where counters do not increase as expected. Treat anomalies according to risk policy and credential capabilities. Consume challenges atomically across verifier instances and bind registration challenges to the already authorized account. Password or help-desk fallback can determine the effective assurance of an otherwise phishing-resistant population.

## 4.3 Mutual TLS (mTLS) & Workload Attestation

TLS 1.3 establishes traffic keys and authenticates the transcript. In a certificate-authenticated handshake, `CertificateVerify` proves use of the certified private key over the transcript, and `Finished` authenticates the handshake under a derived key. With mutual TLS, the server also requests a client certificate and verifies the client's proof. The handshake protects the connection, while application policy interprets the authenticated client identity for each request. [RFC 8446 §§4.3.2 and 4.4](https://www.rfc-editor.org/rfc/rfc8446.html)

```text
Export worker                         Export API
   |-- ClientHello, key share ----------->|
   |<- ServerHello, key share ------------|
   |<- {EncryptedExtensions, CertRequest}-|
   |<- {server Certificate, Verify, Fin}--|
   |-- {client Certificate, Verify, Fin}>|
   |==== authenticated application data ==|
   |                       resolve peer identity, apply policy
```

Braces denote handshake messages encrypted after ServerHello in this full handshake. A server that requires client authentication rejects a missing or unacceptable client credential. Configure both peers' accepted identities and trust anchors. Consider resumption and connection lifetimes when rotating or withdrawing credential trust. An open connection may carry many requests, and connection authentication alone gives no fresh authorization decision on each one.

In a restricted facility, a dispatch desk verifies the courier's badge and the courier checks the receiving office's authority before handing off records. Badge issuance can depend on a prior inspection and registration, just as workload enrollment depends on platform evidence. The courier still needs approval for the parcel.

SPIFFE defines workload identities, trust domains, and SPIFFE Verifiable Identity Documents (SVIDs). An X.509-SVID carries the SPIFFE ID as a URI identity and supports private-key possession over TLS. A JWT-SVID has a different validation profile and does not by itself provide the private-key proof of an X.509-SVID handshake. SPIRE implements workload and node attestation and credential issuance. SPIRE uses node attestation to decide whether to admit the agent. During workload attestation, SPIRE compares attributes it observes for the local caller with an approved workload registration. Treat host integrity, selector strength, and access to the Workload API as part of the trust boundary. [SPIRE Concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/), [SPIFFE Workload API](https://github.com/spiffe/spiffe/blob/main/standards/SPIFFE_Workload_API.md)

```text
Node evidence -> SPIRE server admits agent -> local workload selector match
                           |                           |
                           +--- issues SVID ----------+
                                                       v
                         peer validates bundle + exact SPIFFE ID
                                                       |
                                                       v
                                      resource policy evaluates request
```

A TLS-terminating gateway becomes the peer at its downstream hop. If the service needs the upstream caller identity, use an authenticated hop and a defined propagation contract, or terminate client TLS at the service. Reject client-supplied identity headers on untrusted paths. Diagnose failing calls by checking bundle age, leaf validity, URI identity, credential reload and application authorization in that order.

## 4.4 Legacy & Air-Gapped AuthN

Disconnected sites can operate local authorities, directories, and credential caches. They must still manage time, key rotation, account removal, and status propagation. The fictional facility uses a local badge office, roster, and reader network. Their functions correspond to distinct protocols.

| Mechanism | Theory and software | Physical analog | Deployment considerations |
| --- | --- | --- | --- |
| Kerberos V5 | A KDC issues a ticket-granting ticket (TGT) and then service tickets. The client proves knowledge of a ticket-associated session key using a fresh authenticator. The service uses its service key to open its ticket | The badge office issues an internal pass used to obtain a desk-specific entry ticket. The desk validates the ticket and the holder's fresh evidence | Manage service principal names, service key versions and keytabs, clock limits, replay state and realm trust. Require mutual authentication where the client must verify the service |
| LDAP | A directory protocol for entries, attributes and queries. A Bind establishes connection authentication through a supported mechanism, such as simple Bind protected by TLS or SASL with a suitable mechanism | A directory clerk controls who can read or change the current roster | Verify TLS before sending reusable passwords. Reject unintended anonymous or unauthenticated binds. Escape filter values with protocol-aware routines and restrict directory reader privileges |
| RADIUS | A network access server (NAS) relays an access request to an AAA service. The server returns Accept, Reject, or Challenge, possibly with network policy attributes. Accounting is a separate protocol function | A checkpoint delegates a decision to a central office and applies the returned entry constraints | Trust and authenticate the NAS-to-server hop and choose a supported protected transport and EAP profile where appropriate. Legacy shared-secret UDP RADIUS has limited protections. Keep network admission separate from application authorization |

[RFC 4120, Kerberos V5](https://www.rfc-editor.org/rfc/rfc4120.html), [RFC 4513, LDAP Authentication](https://www.rfc-editor.org/rfc/rfc4513.html), [RFC 2865, RADIUS](https://www.rfc-editor.org/rfc/rfc2865.html), [RFC 3579, RADIUS Support for EAP](https://www.rfc-editor.org/rfc/rfc3579.html)

```text
Client -> KDC AS  : initial request, usually with preauthentication
Client <- KDC AS  : TGT for TGS + client-readable session information
Client -> KDC TGS : TGT + fresh authenticator + requested service
Client <- KDC TGS : service ticket + client-readable service session key
Client -> Service : ticket + authenticator protected by service session key
Client <- Service : mutual-authentication reply when requested
```

The service ticket targets a service principal. Cached tickets permit service authentication while the issuing system is unavailable, within the ticket and local replay policy limits. Removing an account therefore needs a plan for ticket expiry and local authorization state. Kerberos fits environments with established realm governance, identity infrastructure, and local time services. LDAP can supply group facts to a separate application policy engine. RADIUS fits centralized network admission across devices. Analyze blackout duration and the removal window separately. For an isolated site, rehearse restoration of directory replicas, KDC keys, time sources and trust bundles in dependency order.

## 4.5 Step-Up & Adaptive Authentication

Step-up asks the principal to meet a stronger or more recent authentication requirement for an operation. Adaptive policy uses contextual evidence to choose the requirement. In the facility, a visitor who passed the front desk may need a fresh badge verification before entering a controlled room. The records checkout still requires authorization and independent approval.

| Input | Meaning | Evaluation |
| --- | --- | --- |
| `amr` | Authentication methods references, generally an array of method identifiers | Interpret through the issuer's documented method vocabulary. A method identifier alone says little about recovery and binding |
| `acr` | Authentication context class reference | Map the issuer's class to local requirements. Preserve the mapping version and handle unrecognized classes explicitly |
| `auth_time` | Time of actual end-user authentication in the OIDC profile when supplied | Compare against the operation's maximum age using trusted time. Token issuance time measures something different |
| Risk and intent | Signals and the protected operation the user requested | Bind a pending operation to the session and subject, and check risk and effect parameters again before execution |

```text
Client -> Export API : request with current session evidence
API -> Client        : insufficient authentication, required class or age
Client -> Issuer     : authenticate for this requirement
Client <- Issuer     : new evidence bound to same login transaction
Client -> API        : retry exact operation with refreshed evidence
API                  : verify assurance, current grant and approval
```

RFC 9470 defines an OAuth resource-server challenge for insufficient user authentication and parameters for asking for the required class or maximum age. OIDC supplies claims that describe the resulting authentication when supported. Treat a refreshed session as new input to policy. An account switch, changed destination, expired approval, or conflicting step-up result invalidates the pending operation or requires a new decision. Avoid repeated step-up loops when the identity provider cannot satisfy the requested class. [RFC 9470](https://www.rfc-editor.org/rfc/rfc9470.html), [RFC 8176](https://www.rfc-editor.org/rfc/rfc8176.html), [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html)

### Worked example — verify Ada and the export worker

1. Enroll Ada's passkey during an authenticated enrollment flow. Record its RP, credential ID, public key and internal principal binding.
2. Require a fresh assertion with UV for the export session. Verify origin, RP hash, challenge, flags, signature, and session-to-principal binding. Consume the challenge and record authentication time and class.
3. Have the worker obtain its workload credential through the platform's attestation and issuance flow. On the Export API connection check the precise SPIFFE identity and certificate proof.
4. Pass Ada and the verified worker identity into the authorization flow. Require Ada's live access and approval for R7 before permitting release.

| Variation | Expected result and diagnosis |
| --- | --- |
| Challenge reused | Reject the second consumption. Inspect transaction state and issuance time |
| Valid passkey for a different RP or unexpected origin | Reject the ceremony before session issuance |
| UV absent for an export requiring UV | Offer an approved equivalent method or stop the export |
| Trusted certificate, wrong workload identity | Reject peer mapping even though the chain validates |
| Auth event outside maximum age | Step up within the same user and operation binding |
| Fresh authentication and expired independent approval | Deny the effect and require approval under current state |

Measure challenge failures by stage, recovery completion and abuse reports, certificate renewal errors, and the fraction of users who can finish a required step-up with their enrolled authenticators. Separate verifier outages from adverse policy outcomes. Recover by restoring the failed trust dependency and testing a controlled session before reopening the sensitive path.

> **Anti-patterns.** Counting two passwords as MFA, accepting any valid peer certificate, assuming biometrics travel to the application server, reusing a ceremony challenge, and treating issuance time as authentication time all distort the evidence in an access decision.

[Continue to Module 5](../05-federation/README.md)
