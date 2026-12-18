---
title: "Policy input, persistence and verification"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Policy input, persistence and verification

[Module 6](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Decision contract

```text
DecisionInput
  tenant, subject, actor, action, object_id, object_version, destination
  active_roles, graph_revision, minimum_graph_revision
  label_state, authentication_event, task_grant, approval_state
  conflict_class_state, now, policy_version

DecisionOutput
  effect, internal_reason, evidence_revisions, required_obligations
```

Obtain policy inputs from identified producers. The client supplies locators and action parameters. The service resolves subject and actor from verified evidence, derives the operation from its route, and queries authoritative facts. Enforce mandatory obligations before exposing the effect. The enforcement point handles unknown error, timeout, and partial input outcomes under the operation's policy.

| Storage relation | Key | Invariant |
| --- | --- | --- |
| Role assignment | Tenant, principal, role | Role eligibility and static SoD are checked under the same assignment consistency boundary |
| Relation tuple | Tenant, object type and ID, relation, subject or userset | Type-check and authorize writes, with scope preserved on both endpoints |
| Object security label | Tenant, object, object version | Label changes and content publication advance the version used by authorization |
| Ethical-wall selection | Tenant, canonical person, conflict class | First successful decision binds a dataset. Competing datasets cannot each create a committed selection |
| Policy revisions | Tenant or platform scope plus policy revision | Keep policy source, approval, applicable schema and deployment status. Audit evaluation against immutable historical references |

A first-access transaction can atomically create or obtain the ethical-wall selection row under a unique key, then allow only when the stored dataset equals the requested dataset. Place that boundary before disclosure and define how cancelled or failed deliveries affect the selection. Some policies conservatively retain it after authorization; others require a controlled record of committed disclosure. A log emitted after returning bytes cannot serialize this decision. Multi-region deployments need a common authority or correctly fenced ownership for the same conflict key.

## Execute the policy model

From the repository root, run `python3 playground/iam/policies/demo.py`. The [exercise](../../../playground/iam/policies/demo.py) implements label dominance and a hybrid policy combiner over supplied facts. It verifies incomparable compartments and result semantics for missing or stale graph data, tenant mismatch, explicit veto, absent resource relationship, and unmet context or confidentiality constraints. It uses Python 3.9 or later and prints `12 assertions passed for label dominance and hybrid authorization`. It does not implement a graph service or a classifier. Pair it with the [Module 1 acceptance exercise](../01-axioms/IMPLEMENTATION.md) to see how persistence enforces a separate operation invariant.

For a production replacement of the combiner, record cohort or fixture inputs with expected outcomes. Evaluate policy changes in a shadow path with results recorded only as diagnostics. Compare expected grants, vetoes, indeterminate outcomes, and obligations independently. Test races around revocation and new content, and inspect any disagreement before promoting the policy or data model.

```text
Versioned policy + fixed facts -> candidate evaluator -> compare effects
Versioned policy + fixed facts -> baseline evaluator  -> and obligations
                                                        |
                                             review intended changes
                                                        v
                                           roll out, monitor, rollback
```

Rollback of a policy bundle cannot restore relationship rows or replay a previously allowed effect. Maintain separate rollback procedures for policy, schema, graph writes, and released data. Choose time and consistency assumptions for each check. Before deployment, test list and search authorization against the same policy as point reads, including missing attributes, large graphs, and a partition that prevents obtaining a required revision.
