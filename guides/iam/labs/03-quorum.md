# Lab 3 — Mandatory Access Control & Two-Person Integrity

[Lab index](README.md) · [Authorization models](../06-authorization/README.md)

## 1. Lab Title, Domain & First-Principles Objective

Build a fictional records copy service with mandatory confidentiality and integrity lattices, explicit need-to-know, and two valid signatures from three eligible independent custodians. The quorum binds a specific operation. The application separately enforces mandatory constraints and single consumption.

## 2. The Scenario & Threat Model

Ada must release a synthetic copy of R7 inside a secure records facility. An actor may present two credentials for one person, reuse expired approval, or request an improperly labeled destination. Trust the enrollment and policy authorities, and verify that caller fields cannot set eligibility or labels. This fixture concerns document custody.

## 3. Architecture & Build Specifications

```text
Trusted subject + resource + destination -> OPA -> mandatory decision
Request digest -> eligible officers -> signature and identity checks
                           Both checks -> transaction -> gated effect
```

1. Install OPA v1 locally and load [policy.rego](../../../playground/iam/labs/03-quorum/policy.rego). Populate input from authenticated sources with subject, resource, and destination tenant, confidentiality and integrity labels, and current need-to-know. Each label has a numeric level and a compartment array. Enforce the input types before evaluation. [OPA Policy Language](https://www.openpolicyagent.org/docs/policy-language)
2. Apply [schema.sql](../../../playground/iam/labs/03-quorum/schema.sql) on a disposable database. Store an immutable request with tenant, person, resource, version, action, destination, policy revision and expiry. Register the public keys of three independent eligible people. Alternate credentials resolve to their canonical person.
3. Use [quorum.mjs](../../../playground/iam/labs/03-quorum/quorum.mjs) to see the exact signed transcript. Present those parameters to each signer before approval. Verify signatures against current roster keys, exclude the requester and require two distinct persons. Use separate request types for copying a record and opening an emergency session.
4. Resolve fresh policy and officer state in the trusted transaction boundary, verify the quorum, and insert one outbox row per request ID. Immutable request and approval rows plus durable single consumption define the acceptance boundary. At the destination, gate the release against current policy and deduplicate by job ID. For a temporary emergency session, restrict scope, expire automatically, and record activation, use and review.

## 4. Intentionally Flawed "Broken Design" Challenge

A reviewer sees “two valid signatures,” but the approval count is grouped by credential ID. Identify which property of independent authorization this count fails to establish. Next inspect a checkout form that displays a destination outside the signed operation. State which guarantee the release service cannot infer from those signatures.

## 5. Adversarial Red-Team Verification Suite

Run `node playground/iam/labs/03-quorum/check.mjs` from the repository root. The runner covers alternate credentials for one person, policy denial despite signatures, changed destination, expiry, valid release and reuse of a consumed request.

With OPA v1 installed, use `opa test playground/iam/labs/03-quorum -v`. The policy fixtures exercise the four flow constraints, missing need-to-know, and an incomparable compartment. For a concurrency integration test, submit the same valid request twice concurrently against a disposable database and count one outbox row and at most one destination receipt. Repeat while disabling one officer and compare the result to the authoritative revision at release. The OPA and database scenarios were not executed here.

## 6. Reference Solution & Hardening Checklist

- Count independent eligible people and bind signatures to the exact operation. Use the current roster rather than public keys supplied with requests.
- Deny lower confidentiality output or higher integrity writes under the chosen strict policies even with a quorum.
- Prevent changes to signed rows and use transactional uniqueness for the acceptance record. The in-memory Set shows the decision boundary in one process.
- Keep key custody, roster updates, emergency expiry, release receipts and audit independently reviewable.
