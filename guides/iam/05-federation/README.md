---
title: "Federation & Delegated Authorization Protocols (The Wire Layer)"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review and protocol interoperability exercises pending"
---

[Master index](../README.md) · [Module 4](../04-authentication/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

# Module 5. Federation & Delegated Authorization Protocols (The Wire Layer)

Federation lets one security domain rely on a bounded claim from another. Delegated authorization gives a client authority to call a resource server within a defined scope. An engineer should be able to name the party that issues each artifact, who may consume it, how it binds to a transaction, and what the resource server still has to decide. This chapter assumes Module 3's token validation model and Module 4's authentication mechanics.

## 5.1 OAuth 2.1 Framework

OAuth defines how a **client** obtains access to a **resource server** using authorization from a **resource owner** or authority recognized by the deployment. An **authorization server (AS)** authenticates parties as applicable, evaluates a grant, and issues tokens. An access token is evidence presented at the resource server. It can be an opaque reference or structured token. User authentication and the format of identity claims require additional profiles. OAuth 2.1 is an Internet-Draft. This chapter uses draft-18 for the consolidated framework and cites published RFCs for deployed extensions and security requirements. [OAuth 2.1 draft-18](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1-18), [RFC 9700, OAuth Security BCP](https://www.rfc-editor.org/rfc/rfc9700.html)

In the facility, the records custodian can authorize a courier to collect a specific file. The authorization office validates the request and issues a limited pickup credential. The dispatch desk recognizes that credential under its own acceptance rules, including which facility and parcel it covers.

```text
Client generates verifier v and challenge BASE64URL(SHA256(v))
Client -> Browser -> AS : authorize, redirect_uri, scope, state,
                          code_challenge, code_challenge_method=S256
Browser <----------> AS : login and authorization as applicable
Client <- Browser <- AS : code, state, issuer where profiled
Client -> AS token      : code, v, redirect_uri as applicable,
                          client identification/authentication
Client <- AS token      : access token, optional refresh token
Client -> Resource API  : access token and optional sender proof
API                      : validates token, then enforces resource policy
```

Proof Key for Code Exchange (PKCE) binds the authorization code to the original client transaction. The AS stores the challenge with the code and validates the verifier during redemption. `state` correlates browser responses to an initiating session and can provide CSRF protection when bound correctly. OIDC `nonce` binds an ID token to an authentication transaction when used. In a multi-issuer client, verify the responding AS identity and redeem with the endpoint selected before redirect. Short-lived, single-use codes and exact redirect matching bound credential routing. Confidential clients also authenticate at the token endpoint using their configured mechanism. Public clients cannot keep a deployment-wide secret confidential. [RFC 7636, PKCE](https://www.rfc-editor.org/rfc/rfc7636.html), [RFC 9207, Issuer Identification](https://www.rfc-editor.org/rfc/rfc9207.html), [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)

| Flow | Mechanics and facility analog | Deployment |
| --- | --- | --- |
| Authorization code with PKCE | A short-lived claim check requires a separately retained secret before exchange | Interactive browser and native clients. Store transaction state safely, validate exact route and context, prevent code reuse, and exclude credentials from telemetry |
| Client credentials | A registered office obtains a permit under its own authority | Confidential machine client authenticates directly and requests an audience and scope. Assign service permissions explicitly and avoid fabricating a user identity |
| Device authorization grant | A terminal shows a short pairing code while the user verifies and approves at a separate staffed desk | Use for constrained devices. The device gets a device code and user code, then polls at the advertised interval. Handle `authorization_pending`, `slow_down`, denial and expiry. Make explicit what device and operation the user is approving |
| Implicit and resource-owner password grants | Returning an access credential in the browser redirect increases exposure. Collecting the user's password at the client expands credential custody and interferes with modern authentication | OAuth 2.1 draft omits both. RFC 9700 discourages implicit issuance unless the specified leakage and replay concerns are addressed, and forbids the password grant |

[RFC 8628, Device Authorization Grant](https://www.rfc-editor.org/rfc/rfc8628.html), [RFC 9700 §§2.1 and 2.4](https://www.rfc-editor.org/rfc/rfc9700.html)

Audience defines which resource should consume the token. Scope gives a bounded category of operations under that resource's policy. Neither alone establishes object-level access. For refresh tokens, bind them to the client and grant. Where required by profile, rotate with reuse detection or sender-constrain them. Design client concurrency around refresh rotation and distinguish expired login, lost refresh state, and suspected reuse.

## 5.2 OpenID Connect (OIDC)

OIDC adds an end-user authentication layer to OAuth. Adding `openid` requests OIDC semantics. The OpenID Provider (OP) issues an ID token intended for its relying party (RP). An access token is intended for its corresponding resource server, possibly UserInfo. For the facility, a signed letter identifying an employee is addressed to the front desk. A pickup permit is addressed to the records office and carries different authority.

| Artifact | Consumer | Verification |
| --- | --- | --- |
| ID token | RP client | Validate issuer, client audience and authorized-party rules as applicable, signature and key profile, expiry, and nonce when sent. Apply authentication time and class policy where required |
| Access token | Intended resource server | Validate token profile, active status or expiry, issuer, audience, permitted action and sender binding if required. Enforce object and tenant policy |
| UserInfo response | RP using its access token | Authenticate to the intended endpoint according to the profile. Compare the returned `sub` exactly with the ID token subject before using other claims |
| Discovery metadata and JWKS | RP and configured verifiers | Fetch discovery through an approved issuer path, verify exact issuer equality, and use the configured key set URL. Constrain remote metadata access and key refresh |

```text
Configured issuer -> discovery document -> endpoints, jwks_uri
                                          |
                                          v
                                    trusted key set
Auth response -> token endpoint -> ID token -> RP login session
                               -> access token -> UserInfo/API
                                                  |
                                     compare UserInfo sub at RP
```

Discovery uses the issuer's OIDC `.well-known/openid-configuration` location. The resulting metadata defines issuer, endpoints, key set, and supported protocol features. Decide which are acceptable at onboarding. Scope cached keys by issuer and purpose, and treat key IDs as selectors within that scope. To rotate, publish the new key before signing, let verifiers refresh, and preserve old verification keys until legitimate old tokens expire. Handle compromise through targeted withdrawal and stale-cache controls. Unknown key IDs should trigger bounded, coalesced refresh, with verification failing if the expected key is still absent. [OIDC Core 1.0, errata set 2](https://openid.net/specs/openid-connect-core-1_0.html), [OIDC Discovery 1.0, errata set 2](https://openid.net/specs/openid-connect-discovery-1_0.html)

Map expected issuer and subject to the stable principal from Module 2. Keep ID tokens out of API credential paths and tokens out of session logs. An RP can maintain an opaque local session after validating OIDC login. It owns local session expiry and account recovery policy, even when authentication occurs elsewhere.

## 5.3 SAML 2.0

SAML transmits assertions about a subject, authentication event, or attributes. In Web Browser SSO, the **identity provider (IdP)** issues a response and the **service provider (SP)** accepts it at an assertion consumer service (ACS). Metadata identifies entities, bindings, endpoints and trusted keys. At the facility, an accredited partner office sends a signed visitor authorization addressed to the local reception desk. Reception checks the recipient, intended visit, dates and issuer before creating a local entry permit. [SAML 2.0 Core](https://docs.oasis-open.org/security/saml/v2.0/saml-core-2.0-os.pdf), [SAML 2.0 Profiles](https://docs.oasis-open.org/security/saml/v2.0/saml-profiles-2.0-os.pdf)

```text
SP-initiated
User -> SP   : visit protected route
SP -> IdP    : AuthnRequest through browser, correlation ID and RelayState
IdP          : authenticate under tenant connection
IdP -> ACS   : SAMLResponse through browser, RelayState
SP           : validate signed evidence, recipient, conditions,
               request correlation and replay state -> local session

IdP-initiated
User -> IdP  : select configured SP
IdP -> ACS   : unsolicited SAMLResponse
SP           : apply explicit unsolicited-response policy and replay checks
```

SP-initiated SSO can correlate `InResponseTo` to an outstanding request bound to a browser session and tenant connection. An IdP-initiated login lacks this SP-created transaction. Enable it only with an explicit connection policy, fixed trusted destinations, replay prevention, and a safe account and tenant selection experience. Treat RelayState as a correlation handle or validated local route. Avoid using assertion fields for broad tenant or administrator assignment without local mapping.

XML Signature canonicalizes data for digest and signature processing and references signed elements by configured rules. A valid signature over one element gives no assurance about another element selected for application processing. XML Signature Wrapping takes advantage of a mismatch between the element the verifier checks and the element the application uses. Use a maintained SAML library and consume the verified assertion or response-derived object. Enforce the configured signed-element profile, reject ambiguous IDs and unsupported transforms, and disable external resource resolution in the parser. Verify issuer and key from metadata, destination and bearer recipient, audience, time bounds, and replay status. If the message uses encryption, also enforce the required issuer signature policy. [W3C XML Signature 1.1](https://www.w3.org/TR/xmldsig-core1/), [Somorovsky et al., SAML security analysis (2012)](https://www.usenix.org/conference/usenixsecurity12/technical-sessions/presentation/somorovsky)

## 5.4 Advanced Token Patterns

A facility can issue a new parcel permit for a second desk on presentation of a valid first permit and the courier's own credential. The second desk validates the new audience and the courier's possession proof. These are distinct properties: exchange creates a credential for a different context, while sender constraint controls who can use it.

```text
Worker -> AS : authenticate as client, exchange subject_token,
               optional actor_token, request Export API and reduced scope
AS           : validate input token types, actor, subject, audience and task
Worker <- AS : issued_token_type, token, scope, lifetime and sender binding
Worker -> API: exchanged token + request proof or bound TLS credential
API          : verify issuer, audience, sender, task and current policy
```

| Pattern | Mechanics | Enforcement and failure modes |
| --- | --- | --- |
| RFC 8693 Token Exchange | The client submits a subject token, optionally an actor token, and may request a resource, audience, scope or token type. AS applies its exchange policy | Preserve `sub` and current actor semantics for delegation where profiled. Impersonation can present the effective subject without actor semantics. Never assume exchanging a token automatically revokes or links the lifetimes of input and output tokens |
| DPoP | Client sends a signed proof JWT. The access token references a public-key thumbprint. The proof includes HTTP method and target URI, issued time and a unique ID, plus access-token hash at the resource server and a nonce where required | Verify proof type, supported asymmetric algorithm, key and token binding, request parameters, age, hash, and replay policy. Honor the RFC target URI normalization rules. The proof covers the specified HTTP binding, while task policy binds query/body parameters when those affect authority |
| Certificate-bound access tokens | AS associates the token with a client certificate thumbprint. Resource server verifies that the presented certificate is the one bound to the token in the mutually authenticated connection | Keep the verified peer certificate available at enforcement. Plan token renewal when cert changes. Client authentication at the token endpoint and certificate binding of issued tokens are distinct mechanisms |

[RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html), [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html), [RFC 8705](https://www.rfc-editor.org/rfc/rfc8705.html)

DPoP can fit clients using application-layer HTTP proof and deployments where TLS terminates at a trusted edge. It needs consistent URL interpretation and bounded proof replay state at the protected service. Certificate binding can fit managed workloads with client cert enrollment and direct TLS or deliberate verified cert propagation. If the sender key is compromised or its authorized client misuses it, neither mechanism supplies independent intent. Protect keys, narrow the token and enforce task parameters and live authorization.

## 5.5 Multi-Tenant B2B2B Federation

**Home realm discovery (HRD)** selects a configured identity connection for login. Use a tenant-specific hostname or invitation, user selection, or a governed domain hint. A hint can tell the application where to start. It supplies no proof that the visitor belongs to a tenant. A cross-tenant bridge lets one organization sponsor a partner identity in a second. Trust hinges on a local agreement and each pairwise boundary.

In the facility, a subcontractor shows credentials from its employer. A prime contractor vouches for the task, and the receiving facility issues a locally scoped visitor permit. The employer's badge, sponsor relationship, and permission to enter this site come from distinct authorities.

```text
Org C user -> T1 portal -> route to configured Org C or broker connection
                              |
                              v
                        verify exact issuer, client and transaction
                              |
                        resolve (connection, verified subject)
                              |
                        verify T1 invite + Org B sponsorship
                              |
                        T1 local membership -> case-specific permissions
```

| Control | Implementation |
| --- | --- |
| Connection isolation | Key configuration, keys, callbacks, metadata and claim mappings by connection and tenant. Require explicit association when multiple tenants trust a shared IdP |
| Sponsorship and bridging | Represent each directed sponsorship with eligible actions, external organization, time and owner. Make onward delegation explicit rather than inferring it from graph connectivity |
| External organization sandbox | Restrict search visibility, default permissions, organization administration, sharing and export destinations. Use explicit tenant and case references in grants |
| Account linking | Require proof and policy for linking across issuers. Preserve intended local account and tenant across redirects and recovery |
| Offboarding | Disable the local membership and its downstream tasks when invitation, sponsor, connection, or partnership ends. Reconcile event-driven removal with periodic inventory |

Keep issuer and tenant mapping in server-side transaction state. Compare them on return before assigning a session. A mismatch can signal a configuration error, stale invitation, or account from a different realm. Return a bounded error and preserve a safe internal trace without exposing which other tenant or organization exists. Make emergency connection disablement exerciseable. A direct per-tenant federation link can simplify trust for a few large partners. A broker can centralize operations at scale, while increasing the impact of incorrect claim translation or broker compromise. [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207.html), [NIST SP 800-63C-4, Federation and Assertions](https://pages.nist.gov/800-63-4/sp800-63c.html)

### Worked example — partner login and a scoped export exchange

Assume Ada's employer is Org C, Org B sponsors her T1 access, and the records application has an approved OIDC connection. T1 allows only the export of R7 to a registered destination following independent approval.

1. Resolve Ada's invitation to the connection and start code flow with a server-side transaction binding, PKCE and nonce. Confirm issuer, transaction, and intended RP at return.
2. Map the verified issuer and subject to Ada, then check T1 membership and sponsor status. Open a tenant-bound session using the verified authentication class.
3. Have the registered worker exchange subject evidence for an Export API token under its own authenticated identity. Ask for a reduced operation envelope and a supported sender constraint. The AS preserves subject and current actor under the deployment profile.
4. At the API, validate the incoming token and sender binding, then check task grant, record version, live membership and approval. Audit the session, exchange and export separately.

| Variation | Expected result |
| --- | --- |
| Callback arrives under another issuer | Abort before redeeming with an unselected token endpoint |
| Correct issuer and matching email, different subject | Resolve a distinct binding and require local eligibility |
| UserInfo returns a different subject | Reject the inconsistent identity response |
| Exchange requests additional audience or authority | Deny or issue only what explicit policy permits |
| Valid subject token, wrong actor certificate or DPoP key | Reject the sender binding |
| Sponsor is withdrawn after token issuance | Deny the operation under the stated live membership check |

Observe failures by protocol stage: discovery, callback binding, token endpoint, assertion validation, tenant membership, exchange or resource policy. During a federation outage, expire unfulfilled transactions and preserve bounded state for safe retries. Test key rollover and a deliberate issuer mismatch before enabling new connections.

> **Anti-patterns.** Global email-based account linking, redirect wildcards, treating ID tokens as API permits, trusting an XML signature result without retaining the verified element, and accepting broad exchanged tokens across tenants all misplace authority.

[Continue to Module 6](../06-authorization/README.md)
