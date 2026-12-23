---
title: "Capstone Architectural Blueprints (Putting It All Together)"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent architecture review and capstone integration and assurance validation pending"
---

[Master index](../README.md) · [Module 9](../09-governance/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence](RESEARCH.md)

# Module 10. Capstone Architectural Blueprints (Putting It All Together)

The four blueprints apply the same access equation to different resources, trust boundaries, and failure budgets. An engineer should be able to identify the authority for every input, trace a permitted operation through its last enforcement point, and explain when a withdrawn grant stops having effects. Each blueprint uses an illustrative design. The classified-pattern example concerns document custody in a fictional facility.

| Blueprint | Protected effect | Key authority boundary | Critical verification |
| --- | --- | --- | --- |
| A. Classified-pattern secure records | Release a controlled copy to an authorized same- or higher-label destination | Clearance eligibility, compartment and task custody come from independently governed sources | Mandatory label flow and two-person consumption at the release boundary |
| B. Global legal and financial platform | Disclose case content or issue an export | Tenant membership and matter relationship coexist with conflict history | No leak through queries, embeddings, derived outputs, or stale publication |
| C. Zero-trust service and agent mesh | Execute a bounded delegated tool effect | Workload identity, initiating user authority and task intent are distinct | Signed delegation, sender binding and last-hop enforcement |
| D. Consumer and B2B2B SaaS | Create tenant session and access eligible tenant objects | Authentication connection, tenant membership and partner sponsorship are distinct | Exact transaction binding and no cross-realm escalation |

## Blueprint A. Fort Knox / Military Classified Command System Patterns

**Mechanism.** Model a fictional high-security records service that issues controlled copies. A clearance ceiling limits permitted active labels. The active label and object labels govern confidentiality flows under a Bell–LaPadula-style policy. Eligibility to access classified information, compartment authorization and need-to-know are distinct inputs. The export requires independent approval and a destination that can enforce the required label. The design uses publicly documented PIV/CAC and dual authorization concepts. [Executive Order 13526 §4](https://www.archives.gov/isoo/policy-documents/cnsi-eo.html), [ODNI ICD 704](https://www.dni.gov/files/documents/ICD/ICD-704-Personnel-Security-Standards-and-Procedures-for-Access-to-SCI-2018-06-20.pdf), [FIPS 201-3](https://csrc.nist.gov/pubs/fips/201-3/final), [DoD CAC Security](https://www.cac.mil/Common-Access-Card/CAC-Security/)

**Physical lens.** The facility verifies the requester's credential at an entry point. A room custodian checks compartment assignment and the approved duty. Independent custodians attest to the same copy request. The destination checks the handling label and completes the custody transfer. Possession of a badge gives no power to override the transfer desk.

**Software lens.**

```text
Requester PIV/CAC -> mTLS gateway -> release PEP ----> labeled record store
Approver  PIV/CAC -> approval PEP         |                  |
                         |                v                  v
               operation-bound approval  PDP <- eligibility / compartment PIP
                                          |
                            release at gated destination
                                          |
                             custody and audit checkpoints
```

1. The credential authority binds card keys to eligible people under the approved profile. The gateway validates the certificate path, configured card identity fields, status and handshake proof. It maps the verified card to a stable person in the local registry.
2. The request PEP resolves R7 and an approved destination. The PDP checks the requester's active label dominates the record for reading, and the output destination dominates the active label for writing. It checks the specific compartment and need-to-know independently of the level.
3. Independent eligible people authorize the exact tuple, including version, destination, purpose and expiry, under the local dual-control policy. Requesters and approvers authenticate separately. Alternate accounts cannot count twice. The application records signed or otherwise strongly attributable approval evidence before effect.
4. The release component consumes approval once, rechecks authority against current local state and enforces the destination boundary. Changes to the operation or label invalidate the old approval. Publish an audit receipt with record version, handling label reference, identities, evidence revision and actual transfer outcome.
5. On departure, remove eligibility and compartment memberships, handle credential status and disconnect active access. With disconnected operation, accept only within the defined freshness interval for status and roster evidence. Recovery requires trusted status data and replay or reconciliation before reopening protected release.

| Failure or trade-off | Expected behavior |
| --- | --- |
| Valid card for a person absent from the compartment roster | Deny without disclosing the record |
| Destination dominates the level but lacks a category | Mandatory denial |
| Two approvals resolve to the same person or are consumed in a race | No second effective approval or release |
| Roster freshness limit passes during isolation | Halt protected release. Restore with current verified authority |
| Audit checkpoint is unavailable | Apply the predeclared obligation policy. Preserve pending records within the protected boundary |

Verify with synthetic labels, credentials and destinations. Measure status age, elapsed time to effective denial, dual-authorization enforcement and completeness of custody receipts. A workflow that needs authorized downgrade requires a distinctly governed release and review process. This blueprint limits its effects to same- or higher-label destination releases.

## Blueprint B. Global Multi-Tenant Legal / Financial Platform

**Mechanism.** A global service stores case materials for multiple organizations. Workforce or platform roles govern administrative duties and tenant roles govern customer operations. Case relationships determine which matter objects a member can use. Ethical walls veto access when assignment or conflict history prohibits it. Tenant isolation and a scoped retrieval pipeline constrain both direct reads and derived responses.

**Physical lens.** A facility manager grants access to a customer floor. A case custodian grants access to a specific cabinet. Conflict staff can bar access for someone who works for a competing client. A supervised researcher receives passages from approved shelves and cites only those passages.

**Software lens.**

```text
Customer IdP -> tenant session -> API PEP -> policy decision
                                    |           |-- tenant roles
                                    |           |-- case tuple graph
                                    |           +-- conflict ledger
                                    |
                                    +-> PostgreSQL RLS -> case data
                                    +-> authorized vector query -> chunk gate
                                    |                              |
                                    |                           model + citation PEP
                                    +-> export job -> destination fence
```

1. Verify federation and sponsorship. Use the tenant selection as a request that must match live local membership. Provision eligible users and group mappings through approved directory connectors. Separate support operators from customer entitlements and activate exceptional support access through a bounded PAM workflow.
2. The case service stores tenant-qualified records and relationships, with document version and permitted indexing scope. Serving uses a role subject to RLS, with trusted transaction-local tenant context. The application adds case and conflict conditions. Independent storage and export policies keep object paths tenant-bound.
3. A case query resolves candidate scope at a required graph revision. If first access touches a protected conflict class, claim that class under a common authority before disclosing case content. A higher global role cannot bypass the wall through the standard read path.
4. Search constrains candidates by tenant and authorized case. Recheck each chunk's live access and version before prompt construction. Keep retrieved content in the approved boundary, validate citations against permitted context, and apply output controls before returning protected text.
5. Exit or a case move revokes affected relationships, advances revision and session or grant fences, stops future retrieval and release, and invalidates derived caches. Coordinate retentions and tenant erase boundaries through per-scope keys and documented backup disposition.

| Condition | Expected behavior |
| --- | --- |
| Collision of visible record IDs among tenants | Tenant-qualified keys return content only for the verified tenant |
| Two first accesses to competing matters in different regions | Common conflict authority permits at most one incompatible selection |
| Revocation delivered before index refresh | Live gate blocks stale chunks before model inclusion |
| Approximate query returns too few permitted results | Report the allowed result set or use scoped fallback |
| Tenant requires stronger custody or residency | Place its storage, processing, backups and keys under the declared regional or dedicated boundary |

Measure tenant isolation cases, stale access window, graph and retrieval latency, case-scoped recall, unauthorized chunk exposure in test traces, and effective withdrawal after directory updates. Regions may replicate allowed reads, but history-based conflicts need a defined ordering point. Choose the availability and data residency policy before selecting that point.

## Blueprint C. Zero-Trust Cloud Microservices & Autonomous AI Agent Mesh

**Mechanism.** Bind each workload to a SPIFFE trust domain and identity. Use mutual TLS for peer authentication. Issue a narrower Export API token via OAuth Token Exchange under a policy that preserves the current actor and subject. Require the tool to intersect their authority with a task grant and current resource policy. Cedar or OPA can evaluate known facts. The tool PEP controls the effect. [SPIRE Concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/), [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html), [Cedar Authorization](https://docs.cedarpolicy.com/auth/authorization.html), [OPA Policy Language](https://www.openpolicyagent.org/docs/policy-language)

**Physical lens.** A courier service has its own credential and carries a written instruction from a named sponsor for a particular parcel. Each receiving office checks the courier, addressed permit and parcel. Instructions found inside a parcel give no authority over a different parcel.

**Software lens.**

```text
Platform evidence -> SPIRE node and workload attestation -> agent SVID
User -> task service -> approved task grant                       |
                            |                                     |
                            +------------> token exchange <------+
                                             |
                     token: user, actor, Export API, scope, binding
                                             |
Agent plan -> tool request over mTLS -> tool PEP -> policy + fact sources
                                             |
                              approval gate -> work -> controlled effect
```

1. Register services with a trust domain and strong selectors, enroll nodes, and issue short-lived X.509-SVIDs. Configure exact expected peer identities and trusted domains. Set certificate renewals, trust-bundle overlap, and broker or gateway identity propagation explicitly.
2. Authenticate Ada through a user-facing platform. Issue a signed or dereferenceable task grant for R7, the allowed actions, approved destination and lifetime. The task service checks user eligibility and records the intent. For scheduled service authority use an explicit service grant and owner.
3. The agent authenticates to the AS. The AS verifies exchange inputs and scope intersection, binds the output token to the intended audience and sender as required, and records its actor. Never give general-purpose token minting to the model or let retrieved instructions select a different trust domain.
4. The tool PEP verifies transport and token, compares actor to the expected authenticated workload or sender-binding profile, and maps subject and task. Evaluate Cedar or Rego policy with authoritative object state, supported tool parameters, budgets and approval. Validate the exact approved effect independently of text generated by the model.
5. For asynchronous work, store the task and job identifiers. Before carrying out the operation, repeat the authorization checks using the worker’s verified role. Renew through explicit delegation policy if permitted. On user cancellation, agent quarantine or workload key compromise, withdraw authority, interrupt pending execution, and fence destination release. Log subject, actor, peer identity, action and delivery outcome separately.

| Failure or trade-off | Expected behavior |
| --- | --- |
| Host or selector compromised | Quarantine affected workloads and reissue credentials only after restoring trusted enrollment |
| Model asks for broader action or destination | Reject the actual tool request, regardless of the expressed reason |
| Valid SVID, incorrect peer ID or token audience | Reject before executing tool effects |
| Queue is replayed after task cancellation | Deduplicate and deny stale task before effect |
| PDP or issuer unavailable | Existing credentials obey expiry and required fresh-policy bounds. Hold consequential actions when required evidence cannot be obtained |

Validate tool coverage and off-nominal paths with synthetic tasks. Measure per-task maximum delegated scope, authentication and policy latency, credential rotation reliability, time to suppress cancelled effects, and audit attribution coverage. For an agent allowed to use multiple tools, test that passing through a more capable service does not broaden the initiating grant.

## Blueprint D. Consumer & B2B2B Federated SaaS

**Mechanism.** Use WebAuthn passkeys to authenticate consumer accounts. For enterprise and partner login, route through an approved OIDC connection using HRD and verify the exact issuer and client transaction. SCIM supplies proactive lifecycle intent. A server-side edge session carries selected tenant and assurance evidence. The gateway issues short-lived internal access restricted to the intended service. [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/), [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html), [RFC 7644](https://www.rfc-editor.org/rfc/rfc7644.html)

**Physical lens.** The front desk can enroll a direct visitor or check an approved partner office's letter. A visitor works under a local sponsoring company and can enter only from the receiving site's active roster. The desk issues an internal pass addressed to the appropriate room after verifying the original visitor credential.

**Software lens.**

```text
Consumer --------> WebAuthn RP ---+
                                 |
Enterprise/partner -> HRD -> OIDC +--> local principal + tenant membership
                                      ^             |
Org directory -> tenant SCIM ---------+             v
                                            opaque browser session
                                                    |
                                             gateway issuer
                                                    |
                                             audience JWT
                                                    v
                                  API PEP -> tenant and resource enforcement
```

1. For consumer enrollment, bind each passkey to a stable principal and configured RP. Enforce an explicit recovery policy and establish which tenant switching operations require new authentication or consent.
2. For enterprise login, select the connection from a trusted tenant route or verified invitation, use code flow with PKCE and issuer binding, and resolve issuer and subject. Org B sponsorship and Org C authentication may both be needed. No claim inferred from an email or routing hint grants membership by itself.
3. For enterprise provisioning, bind SCIM credentials per tenant connection. Maintain exact mappings between SCIM accounts, federation identities and sponsor relationships, and reserve tenant-admin permissions for governed assignment. Refuse JIT recreation of suspended enterprise memberships.
4. Rotate the opaque session when authentication or tenant scope changes. Check absolute and idle expiry and CSRF controls at the edge. Issue each internal JWT for a specific audience. Include only the context that audience needs. Internal APIs apply tenant and object policy and appropriate live revocation fences.
5. Protect tenant connection changes through approvals, safe metadata fetch and key rotation. On partner offboarding, stop creating sessions and issuing internal tokens for the affected membership, invalidate live access, and remove pending tasks. Audit onboarding, login, access change and effect.

| Condition | Expected behavior |
| --- | --- |
| Same email through consumer and enterprise login | Distinct mappings unless authorized identity linking completes |
| Correct IdP but wrong tenant or inactive sponsor | No tenant session |
| Device loses passkey | Use approved recovery. Preserve assurance requirements for privileged features |
| Enterprise SCIM deactivates while OIDC still signs in | Authentication can succeed upstream. Local membership remains disabled |
| Browser or service replays a JWT for another resource | Audience or sender policy rejects it. Resource authorization still applies to correct-audience tokens |

Measure passkey and federated login completion separately, tenant-switch and callback isolation, time to stop all affected sessions, and SCIM drift and duplicate-account rates. A shared RP ID and centralized gateway ease some flows while expanding their operational impact. Segment trust configuration and rehearse gateway, signing key and provider failure in representative tenants.

> **Capstone anti-patterns.** Conflating clearance with compartment access, letting vector results outrun case policy, treating an agent as its initiating user, and granting tenant authority from federation hints each suppress an independent check required by the design.

[Continue to Module 11](../11-linux-iam/README.md)
