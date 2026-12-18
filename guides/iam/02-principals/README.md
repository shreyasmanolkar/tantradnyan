---
title: "Identity Taxonomy & Principal Modeling"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review pending"
---

[Master index](../README.md) · [Module 1](../01-axioms/README.md)

# Module 2. Identity Taxonomy & Principal Modeling

[Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

## 2.1 Polymorphic Principals

A credential proves something about its holder. A principal is the stable local reference used in decisions and audit. An organization is an administrative boundary. A membership relates a principal to that boundary. Keeping these entities separate means an employee can rotate credentials without losing grants, a service can join a tenant without acquiring human profile fields, and a tenant can remove access without deleting a user's identity elsewhere.

In a secure records facility, employees, sponsored visitors, and equipment all enter a registry through different procedures. The checkout ledger can refer to any authorized operator through a stable registry entry. It still records which operators can take actions that require a person.

```text
ExternalBinding (issuer, subject)  --> Principal (principal_id, kind, status)
Credential (trusted key binding)  --> Principal
Principal                         --> Membership (tenant_id, principal_id, state)
Membership                        --> Tenant-scoped grants and relations
Request                           --> Subject principal + Actor principal
```

| Model choice | Implementation contract |
| --- | --- |
| Local identity | Allocate an immutable ID. Keep a uniqueness constraint. Retire IDs without reassigning them. Use type-specific tables where humans and workloads have different attributes |
| Federated binding | Enforce uniqueness on the verified issuer and subject pair for each configured namespace. Restrict issuer use by tenant and trust contract. Resolve organization membership separately |
| Tenant data | Put tenant identity in relationship keys or enforce it with composite foreign keys. Keep shared resources in a deliberate sharing model with explicit trust and scope |
| Credential | Bind each credential to a principal with purpose, issuance, expiry, and revocation state. Never store a reusable secret in audit events |
| Lifecycle | Keep account state and tenant membership state separate. Preserve a stable audit reference after deactivation, subject to retention and privacy policy |
| Sensitive role eligibility | Check the principal kind and eligibility explicitly. For two-person approval, deduplicate approved identities through an authoritative person reference when multiple principal records can belong to one person |

With OpenID Connect, a subject is scoped to its issuer. Pairwise identifiers can differ across client sectors even for the same person. Treat email as contact information and require strong evidence and an audited workflow to link accounts. Using a random local UUID helps prevent accidental collisions and reduces guessability. Authorization still applies regardless of how the ID was obtained. [OpenID Connect Core §§2, 8 and 16.15](https://openid.net/specs/openid-connect-core-1_0.html), [RFC 9562, UUIDs](https://www.rfc-editor.org/rfc/rfc9562.html)

A common principal table makes grant evaluation and audit correlation uniform. Separate credential issuance and type-specific eligibility rules preserve assurance differences. When migrating from `user_id`, create canonical identities first, add foreign keys, backfill grants and historical references, compare decisions over equivalent inputs, then switch enforcement. Treat unresolved references as indeterminate and measure their rate before migration cutover.

## 2.2 Human Principals

Human assurance depends on the enrollment authority, authenticator strength, and current relationship to the organization. Sponsorship defines who vouches for a relationship. It does not replace authentication or grant an operation on its own. [NIST SP 800-63-4, Digital Identity Guidelines](https://pages.nist.gov/800-63-4/sp800-63.html)

| Principal | Evidence and physical analog | Software pattern |
| --- | --- | --- |
| Employee | The site's personnel roster supplies a current employment record | Bind a corporate identity to a personnel record. Drive status from an authoritative feed. Keep privileged elevation separate |
| Contractor | A named sponsor vouches for a visitor during a contract interval | Require a sponsor, expiry, and review on renewal. Remove access when the contract or sponsor relationship ends |
| Federated partner | A partner badge proves enrollment elsewhere. Site entry depends on a local trust agreement and invitation | Authenticate through an approved issuer, resolve its subject, and bind the user to explicit tenant membership. Translate external attributes through a local allowlist |
| Anonymous caller | A public lobby permits a narrow set of activities without identifying a visitor | Model an anonymous subject class with public permissions. Rate limits and client signals constrain abuse with limited attribution |
| Ephemeral guest | A visitor receives a temporary admission token | Allocate a pseudonymous principal if state must persist across requests. Restrict it to a sponsor, resource, and expiry. Require explicit linking before upgrading to a durable identity |

Avoid merging guest history into an employee account solely because contact details match. Record who authorized any link and consider narrower recovery options for temporary identities. In a partner portal, measure orphaned sponsorships, expired memberships still granting access, and time from each relationship change to effective enforcement.

## 2.3 Non-Human Identities (NHI) & Workloads

**Secret Zero** is the problem of deciding whether to issue a workload its first credential. The issuer needs evidence that identifies the workload before it can issue that credential. Issuing credentials on demand can remove the need to store a long-lived secret in the application configuration. The issuer still needs a basis for trust, such as a platform identity, an enrollment procedure, or a hardware credential.

In a secure facility, an inventory authority admits a maintenance device with a serial number, custody record, and inspection history. The facility can authorize specific maintenance work for a limited time. A device's self-reported label supplies little assurance on its own.

```text
Platform or device trust anchor
        |
        v
Attestor checks node and caller evidence -> maps to issued workload identity
        |
        v
Issuer issues short-lived credential -> workload proves possession to peer
        |
        v
Peer verifies issuer and identity -> application checks action and object
```

| Workload | Bootstrap evidence | Scope, rotation, and limits |
| --- | --- | --- |
| Microservice on a host | A local identity agent authenticates the node and inspects process identity through OS APIs | Grant by service and environment. Constrain access to the agent endpoint and assume host compromise can affect identities on that host |
| Container | A trusted cluster identity and a verified binding to workload metadata such as namespace and service account | Validate the platform audience and workload placement. Treat mutable labels as policy inputs only when their writers are trusted |
| CI/CD runner | A signed job assertion from the build platform with verified repository, workflow, ref or environment, and audience where supported | Exchange for a short release credential. Apply different policy to pull requests and production deploys. Keep deployment ability out of shared runner identities |
| IoT / hardware | An enrolled device key and, where needed, fresh attestation of platform state | Bind to inventory and maintain revocation, replacement, and ownership transfer. Bound offline operation and define behavior when renewal fails |

An **attestation** is evidence about properties of an environment or device, evaluated against a verifier's reference values and policy. Fresh attestation can establish that a known key signed specified measurements. It has a defined coverage window and measurement boundary. Distinguish a service principal from each instance's credential so one instance can rotate or be quarantined without rewriting every grant. An identity issuer can affect every enrolled workload. Limit issuer scope, separate environments, and test downtime, root rotation, and stale credentials. Static per-device secrets can fit platforms without an attestation mechanism if the enrollment, storage, rotation, and loss-recovery costs are acceptable. [SPIFFE Workload API specification](https://github.com/spiffe/spiffe/blob/main/standards/SPIFFE_Workload_API.md), [RFC 9334, RATS Architecture](https://www.rfc-editor.org/rfc/rfc9334.html)

## 2.4 Autonomous AI Agents & Delegated Principals

A **subject** is the principal on whose behalf the operation runs. An **actor** is the principal performing it. In delegated access, record both. In an impersonation profile, the receiver can see the effective subject without an actor distinction. Select the profile deliberately. For autonomous scheduled work, the service can act under its own identity with a bounded service grant and a recorded owner. [RFC 8693 §§1.1, 2 and 4.1](https://www.rfc-editor.org/rfc/rfc8693.html)

A records courier is authorized to carry a particular envelope under a sponsor's instructions. The checkout desk checks the sponsor's authority, the courier's own permission, and the exact authorization for this delivery. It records each independently.

```text
User -> Agent       : grant for bounded task
Agent -> Issuer     : authenticate actor, present subject evidence, request exchange
Issuer -> Agent     : short-lived token issued for Export API, subject and actor recorded
Agent -> Export API : token and any required proof of possession, exact operation
Export API          : verify token, resolve subject and actor, enforce current policy
```

As a local policy pattern, define all permissions over the same operation tuple, including tenant, record, destination, and time:

```text
effective = user_allowed intersect agent_allowed intersect task_grant
            intersect receiver_policy
```

An intersection can only narrow the modeled authority. Each set needs current authoritative inputs and any vetoes. Token Exchange provides an issuance protocol and claim conventions. Your issuer and resource server must implement the permission calculation, token audience, sender-binding profile, and reevaluation rules. A JWT `act` claim can identify the current actor. Nested actors can record preceding actors for context. Apply RFC 8693's distinction between the current actor for authorization and prior actor history for informational use. [RFC 8693 §4.1](https://www.rfc-editor.org/rfc/rfc8693.html#section-4.1)

Treat model output, retrieved documents, and tool arguments as requests. Put enforcement in the tool service, outside the agent's control. Carry a verified task grant through queue messages and calls. Require a separate human approval for protected effects and bind it to canonical arguments. Limit lifetime and destination. Avoid passing reusable credentials in model context. When a tool invocation is denied, diagnose subject scope, actor scope, task scope, and live object constraints independently. When an agent is compromised, disable its identity, stop its pending jobs, and trace affected subject–actor pairs before restoring a newly provisioned identity.

## 2.5 Organizational & Group Hierarchies

Define the edge direction as `member -> group`. Transitive membership is reachability along those edges. Direct assignment and inherited assignment now have an explicit explanation path. Organization structure can inform a group rule, while tenant visibility and grant inheritance each require a specific policy.

In the facility, a technician belongs to a maintenance team, which belongs to operations. A building policy can honor operations membership. A compartment roster still needs its own authorization rule.

```text
T1: Ada -> Case-4 team -> Legal operations -> eligible for export workflow
T1: Ada -> Regional office -----------------> eligible for local office services
T2: Ada -> External visitor ---------------> no inheritance into T1
```

| Approach | Read and write cost | Failure handling |
| --- | --- | --- |
| Traverse current edges | Reads cost graph work. Writes are direct | Index edges by tenant and member. Use a visited set and bound graph work. Treat an exhausted budget as indeterminate |
| Materialize transitive closure | Reads become indexed lookups. Writes can invalidate many derived edges | Version closure results. If two paths grant membership, removing one may leave the other valid. Reconcile derived state against the graph |
| Dynamic cohort | Evaluate a rule such as `active AND department = legal AND training_valid` or materialize its output | Name each attribute authority, freshness bound, and writer. Treat missing required attributes as indeterminate. Remove stale memberships on source or rule changes |

Reject cycle-creating writes where feasible and handle cycles safely on reads. Maintain tenant boundaries before graph traversal. Version graph decisions with the object and other authorization inputs where stale reads matter. Define whether a removal must be seen immediately by a sensitive request, and propagate a minimum acceptable revision when the application can provide one. Google Zanzibar provides a published example of consistency controls for authorization checks. SCIM's group schema can express nested references, while applications decide their membership and grant semantics. [Zanzibar paper (2019)](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/), [RFC 7643 §4.2](https://www.rfc-editor.org/rfc/rfc7643.html#section-4.2)

### Worked example — delegate a single export

Carry over T1, Ada, and R7 version 12 from Module 1. Assume the export agent has its own workload principal, the Export API is the intended token recipient, and approval remains a separate requirement.

1. Resolve Ada's tenant membership and the agent's workload binding. Confirm that T1 trusts this agent for record exports.
2. Define a task grant for `(T1, R7, version 12, record.export, approved destination)`. Issue short-lived delegated evidence for this recipient and preserve the actor.
3. Have the Export API evaluate the four permission sets. Require the independent approval from Module 1 before committing the export.
4. Record credential references, subject, actor, task ID, membership revision, policy revision, and job outcome. Verify that each denied variation leaves zero output artifacts.

| Variation | Expected result |
| --- | --- |
| Ada, agent, and task all permit R7, with valid approval | Export to the approved destination |
| Agent requests R8, which Ada could export manually | Denied by task scope |
| Ada loses her sole group path after exchange | Denied when checked at the required fresh revision |
| One group edge disappears and another valid path remains | Membership still holds |
| Task retries under a different tenant or actor | Denied by binding or policy, even if the raw record ID matches |
| Issuer is reachable but the graph revision cannot be verified | Hold the protected release and record the freshness failure |

In a legal portal, this model fits export workflows where staff own case authority and a narrow worker needs to generate a file. A scheduled retention report can use a separate service principal if the organization grants that service authority directly. Measure time to revoke delegated access, the number of unexplained grants, and coverage of actor attribution. Diagnose migration or group-sync errors by comparing the stable principal mapping, tenant scope, and membership revision before issuing broader grants.

> **Anti-patterns.** Using email as an ACL key, sharing a human account with automation, accepting an agent-supplied user ID as delegation, trusting unsigned workload labels, and expanding nested groups into indefinitely valid tokens all sever the link between authority and evidence.
