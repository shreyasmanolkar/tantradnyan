---
title: "The 7 Access Control Models (Authorization Theory)"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review and production policy engine validation pending"
---

[Master index](../README.md) · [Module 5](../05-federation/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

# Module 6. The 7 Access Control Models (Authorization Theory)

A valid principal and token establish inputs to the decision. The authorization model determines which facts create a grant and which constraints can prevent an effect. For engineers who can trace enrollment and federation, this module compares seven ways to express authority and develops a hybrid model for the same T1 records platform. Module 7 will address placement of enforcement and storage isolation.

## 6.1 Discretionary Access Control (DAC)

Imagine a matrix indexed by principal and object, with each cell containing operations. An access control list (ACL) stores the object-side view of that matrix. DAC gives owners or designated controllers discretionary power to grant some of those operations. Ownership and the right to change permissions are themselves controlled operations.

In the records facility, a department custodian chooses who can open its ordinary cabinet. The facility still controls entry to the building. Once a person reads a paper, discretionary limits on the cabinet alone cannot stop that person making a copy.

Linux filesystem mode bits express permissions for owner, group, and others. Read and execute on a directory have different effects: listing names and traversing the directory respectively. Creating or unlinking a file involves permissions on the parent directory, with additional restrictions such as sticky-bit rules where relevant. Linux POSIX-style ACLs support named users and groups. The mask bounds named user and group-class entries. In an extended ACL, a permission change on the mode's group class can affect the ACL mask. Default directory ACLs influence newly created children and differ from the directory's access ACL. [Linux ACL semantics](https://man7.org/linux/man-pages/man5/acl.5.html), [USENIX, POSIX ACLs on Linux](https://www.usenix.org/legacy/event/usenix03/tech/freenix03/full_papers/gruenbacher/gruenbacher_html/main.html)

```text
File R7
  owner     : read/write
  named Ada : read/write requested
  mask      : read
  Ada effective as named user -> read
```

For a shared app, model a direct grant as `(tenant, object, grantee, action, grantor, validity)`. Enforce grant and revoke through a separate policy path. Decide whether a user may reshare or only use the item. Revocation has limited effect on prior copies, derived files, search snippets and links. DAC fits project sharing when local stewardship is desired. If an organization must enforce a handling restriction everywhere, add a control with centrally protected labels and a policy the owner cannot waive.

## 6.2 Mandatory Access Control (MAC)

MAC places policy and labels under a central authority. Entity owners cannot override mandatory constraints. A confidentiality label can be `(level, compartments)`. Label `L1` dominates `L2` if its level is at least as high and its compartments contain all those of `L2`. Two labels can be incomparable. For example, `(Secret, {A})` and `(Secret, {B})` each lack the other's compartment. A lattice defines a least upper bound and greatest lower bound for any pair. With ordered levels and sets of compartments, the join uses the higher level and union, and the meet uses the lower level and intersection.

| Model | First-principles flow rule in the simplified label model | Physical analog | Software implications |
| --- | --- | --- | --- |
| Bell–LaPadula | Confidentiality. Allow read only if the subject's active label dominates the object's label. Allow write only if the destination dominates the active label. No read up and no write down | A controlled clerk only reads records admitted at their working level and files derived copies in equally or more restricted storage | Track active working label, clearance ceiling, labels on all sinks and trusted transitions. A process that has read a restricted record cannot write it to a lower output under these rules |
| Strict Biba | Integrity. Allow read only if the object's integrity label dominates the subject's. Allow write only if the subject dominates the target. No read down and no write up | An official ledger is updated through a verification desk that only accepts authenticated source records | Track integrity independently of confidentiality. A lower-integrity service cannot directly update a higher-integrity object. Use a narrowly authorized validation or endorsement path if ingestion is required |

```text
Confidentiality                         Integrity
      High                                   High
        ^                                      |
        | permitted write flow                 | permitted write flow
        |                                      v
      Low                                    Low
```

The table gives simplified rules for a subject with an explicit active label. The original models describe broader state and operation properties, and Biba gives multiple integrity policies. A read-modify-write operation must satisfy every applicable predicate. A subject at high confidentiality and high integrity may need a separate trusted transition for data crossing either boundary. Declassification and integrity endorsement are tightly governed actions with distinct authority and an audit trail. Label and check copies, queues, caches, logs, model inputs, output destinations, and metadata. The label comparison controls a flow only if the system checks the labels on that path. [Bell and LaPadula technical report listing](https://cisre.egr.uh.edu/resources/reading-list/), [Biba, Integrity Considerations for Secure Computer Systems (1977)](https://www.cerias.purdue.edu/apps/reports_and_papers/view/2834/)

## 6.3 Compartmentalization & Need-to-Know

A compartment divides access inside a classification level. Under U.S. classified access rules, eligibility, required nondisclosure agreement and need-to-know are distinct conditions, subject to the applicable rules and exceptions. Sensitive Compartmented Information (SCI) adds specific access controls for covered information. In the records facility, two staff members may have equivalent general credentials and different approved case rosters. A facility permit supplies entry, while the case roster supplies the authority at the cabinet. [Executive Order 13526 §§4.1 and 4.3](https://www.archives.gov/isoo/policy-documents/cnsi-eo.html), [ODNI ICD 704](https://www.dni.gov/files/documents/ICD/ICD-704-Personnel-Security-Standards-and-Procedures-for-Access-to-SCI-2018-06-20.pdf)

An ethical wall separates competing clients or matters. The Brewer–Nash model uses prior access history to constrain future access within a conflict class. A contemporary policy can also preassign conflicts, prohibit simultaneous assignments, or impose different rules by engagement. Model the actual obligation. A history-based design needs atomicity: two concurrent first accesses to competing datasets cannot both observe empty history and succeed. Serialize conflict-class selection and commit a durable access decision before disclosure. Scope history by canonical person when alternate accounts must share restrictions. [Brewer and Nash, The Chinese Wall Security Policy (1989)](https://cgi.cse.unsw.edu.au/~meyden/3441/brewernash.pdf)

```text
Conflict class C
    +-- Company A dataset <-- first authorized access records (Ada, C, A)
    +-- Company B dataset <-- subsequent request encounters wall
                                             |
                                applicable veto -> Deny
```

An explicit deny is a positive policy finding that rejects an otherwise eligible action. Define how it combines with permits, and how missing conflict facts affect protected operations. Keep export, list, preview and search surfaces within the wall. Allowing classified status or matter names to leak through counts can break the objective even if document bytes remain hidden. Expanding a compartment grant or clearing a conflict record is a governed change with provenance and effective time.

## 6.4 Role-Based Access Control (RBAC)

A role associates a job function with permissions. A user-to-role relation assigns eligible roles, and a role-to-permission relation allows actions. A session can activate a subset. This indirection allows policy owners to change a job function once across many staff. At the facility, a dispatcher and an approver hold different duties. A supervisor may inherit dispatch capabilities but uses them only within an active assignment.

| Model | Mechanics | Design and failure modes |
| --- | --- | --- |
| Flat RBAC | Union permissions across eligible active roles | Use stable role keys and explicit tenant scope. Review assignments and the ability to modify role definitions |
| Hierarchical RBAC | A senior role can inherit permissions from junior roles according to a partial order | Define edge direction and review transitive permission growth. Reject conflicting hierarchy writes or cycles when a partial order is required |
| Static SoD | Restrict simultaneous assignment to conflicting roles under a declared constraint | Validate assignments across direct and inherited eligibility. Serialize competing assignments and include canonical identities where needed |
| Dynamic SoD | Restrict activation or exercise of conflicting duties in the same session or workflow | For R7, permit both duties organizationally but prevent the same person requesting and approving the same export. Bind the check to the job and commit under a common consistency boundary |

[NIST RBAC Project and Model](https://csrc.nist.gov/Projects/Role-Based-Access-Control)

**Role explosion** occurs when the role catalog encodes every resource, geography, temporary constraint, and customer combination. A role like `case-exporter` expresses capability. Case membership supplies reachability to R7. Effective time, strong authentication and approval supply runtime conditions. Separate broad platform roles from tenant-level role assignments and case relationships. Diagnose an unexpected grant by tracing active roles, inheritance and scope, then locating any constraint the evaluator failed to apply.

## 6.5 Attribute-Based Access Control (ABAC)

ABAC decides from predicates over attributes of the subject, action, object and environment. It represents policies such as age of authentication, device eligibility, record sensitivity, purpose and destination. For facility checkout, the clerk reads the current roster, export instructions, handling label and visitor's appointment time. Each fact has an owner and an expiry. [NIST SP 800-162, ABAC Guide](https://csrc.nist.gov/pubs/sp/800/162/upd2/final)

```text
allow if
    principal.active
    and action == record.export
    and principal.tenant == record.tenant
    and destination.tenant == record.tenant
    and authentication.age <= maximum_age_for(record.label)
    and approval.matches(canonical_operation)
```

A policy engine cannot determine provenance from a JSON value alone. Define a typed attribute contract with namespace, authoritative producer, accepted values, version, freshness and behavior on unavailable facts. Make request values distinguishable from verified facts. Use time and risk predicates under deterministic test inputs, and ensure policy changes can be replayed against fixture requests.

| Language or engine | Mechanics | Implementation trade-offs |
| --- | --- | --- |
| Rego / Open Policy Agent (OPA) | Declarative evaluation over structured input and data. The policy defines decision documents and the caller consumes their output | Flexible for multiple domains. Pin the decision contract, explicitly handle undefined results, and version policy and bundled data |
| Cedar | Policy language structured around principal, action, resource and context, with entities and schema validation. Matching forbids override permits | Resource and entity schemas support review and validation. Cedar skips policies with evaluation errors and returns diagnostics. Choose application behavior for consequential errors, including fail-closed handling when a veto could not be determined |
| CEL | A typed, embeddable expression language. Host evaluates predicates in a declared environment | Useful for focused conditions. Host defines policy storage, combining rules and interpretation of false, errors or unknown values |
| XACML 3.0 | Standard request attributes, policy and rule combination, decisions and obligations | Supports explicit combining algorithms and outcomes such as NotApplicable and Indeterminate. Integrate obligation execution and define failure treatment at the enforcement point |

[OPA Policy Language](https://www.openpolicyagent.org/docs/policy-language), [Cedar Authorization](https://docs.cedarpolicy.com/auth/authorization.html), [CEL Overview](https://cel.dev/overview/cel-overview), [OASIS XACML 3.0](https://docs.oasis-open.org/xacml/3.0/xacml-3.0-core-spec-os-en.html)

## 6.6 Relationship-Based Access Control (ReBAC)

ReBAC expresses authority through typed relations such as owner, case member or parent. A relationship tuple records a direct edge or a userset reference. A userset is the set of principals related to an object via a named relation. Relation definitions compute permissions using direct membership, traversal and set operations. In the facility, a clerk can view a document because the case containing it lists the clerk's team on its assigned access roster.

```text
Tuple in human notation: user:alice#viewer@doc:1
Equivalent fields:       user=user:alice, relation=viewer, object=doc:1

user:ada --member------> team:T1/legal
team:T1/legal#member --> case:T1/C4 via reviewer
case:T1/C4 -----------> record:T1/R7 via parent
record viewer = direct viewers UNION reviewers from parent case
```

Check a permission by expanding only the model-defined paths using a tuple snapshot. Reachability across any graph edge is too broad. Authorize graph writes and restrict direct tuple types and tenant keys. Use cycle handling and bounded work, and distinguish an incomplete evaluation from a complete deny. Object enumeration needs equivalent authorization semantics. For example, an API that filters an already paginated, unauthorized object list can omit legitimate objects and reveal hidden counts. Use authorized candidates, then recheck dynamic constraints before disclosure.

Google Zanzibar describes tuple storage, userset rewrites and externally consistent checks that can use revisions to avoid old permissions with new content. For example, when publishing fresh R7 content after a revocation, carry the minimum authorization revision that includes that revocation. OpenFGA provides Zanzibar-inspired modeling using authorization models and relationship tuples. Confirm serving consistency and database semantics for the chosen product and deployment before promising a revision guarantee. Model version and tuple data revision solve different problems. [Zanzibar paper (2019)](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/), [OpenFGA Concepts](https://openfga.dev/docs/concepts)

## 6.7 Hybrid Authorization Architecture

A useful combination assigns authority for a distinct predicate to each layer. The facility checks that the worker holds an eligible duty, belongs to the case, meets the handling label and has a recent verified identity and signed checkout approval. Each layer can independently prevent release. Intersect the results inside a defined freshness contract.

```text
Authenticated subject + actor, canonical action and object
        |
        +--> hard tenant and label boundaries
        +--> RBAC capability
        +--> ReBAC resource relationship
        +--> ABAC task, context and approvals
        +--> conflict and other explicit vetoes
        |
        v
Allow with obligations + evidence revisions, or Deny with reason
        |
        v
Enforcement at acceptance and controlled release
```

Define composition before optimizing it. A hard veto wins. All required predicates must be satisfied. A definitive veto can be returned within the allowed disclosure policy even if another input is unavailable. In the absence of a veto, an unavailable required input cannot turn a candidate grant into an allow. Carry obligations such as watermarking or immutable audit event creation to the enforcement point. Define whether obligation failure aborts the effect. Bind checks to policy, tuple and object revisions suitable for the operation.

Minimize latency by resolving common tenant facts once, evaluating cheap hard boundaries early and parallelizing independent data reads after tenant resolution. Batch graph checks for lists and constrain graph and expression budgets. Cache stable model data separately from volatile decision inputs. A cached permit needs a key that covers the subject, actor, action, resource, relevant context and revisions, with an expiry compatible with revocation. Changing any input invalidates the premise of the permit. Local evaluators can reduce hop latency with a cost in distribution and consistency. Remote evaluators can centralize updates with an availability and tail-latency dependency.

### Worked example — hybrid export for Ada and R7

1. Establish Ada, the agent and the T1 task using Modules 4–5. Resolve R7 and the canonical destination within T1.
2. Check Ada's active eligible export role and the worker's workload grant. Resolve Ada's inherited case reviewer relation through her team at the required graph revision.
3. Compare the active handling label with R7 and the destination. Check fresh authentication, expiry, operation-bound approval and distinct approver.
4. Evaluate conflict history and all applicable vetoes. Atomically make any first-access history claim required by policy with the decision boundary. Commit a job and audit evidence, then recheck mutable restrictions at release under the declared consistency contract.

| Variation | Expected result |
| --- | --- |
| Active role and case relationship, required evidence current | Allow with release and audit obligations |
| Active role with no case relationship | Deny for lack of resource authority |
| Team path exists at an older snapshot only | Use the required revision or report indeterminate |
| All grants hold but conflict class already selects another company | Deny by explicit veto |
| Destination is below R7's active confidentiality boundary | Deny protected flow |
| First access for two competing clients races | At most one conflict-class selection can permit disclosure |

Troubleshoot a denial by examining canonical action and tenant, evidence revisions, path to the resource, predicate evaluation, and enforceable obligations. For an unexpected grant, pause the affected action, determine which layer supplied authority, and retest with the original facts and revisions. Track graph depth, timeout rates, veto reasons, expiry and time to revoke. Review grant writers and policy administrators as high-value authorities because they can change the decision without calling the protected API themselves.

> **Anti-patterns.** Granting on any positive layer, trusting mutable self-asserted attributes, encoding every record as a role, using stale graph results with fresh content, and implementing ethical walls only on document downloads each bypass a critical premise.

[Continue to Module 7](../07-enforcement/README.md)
