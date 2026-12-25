---
title: "Learning and implementation dependencies"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Learning and implementation dependencies

[Master index](README.md) · [Review](REVIEW.md)

```text
Access equation -> identity namespaces -> credential and token evidence
       |                  |                         |
       +------ decision + effect contract <--------+
                          |
                    acceptance exercise
                          |
          protocol, storage and operating integration
```

Start with the [decision and effect contracts](01-axioms/IMPLEMENTATION.md) to identify which conditions must remain true at commit. Use the [principal store](02-principals/IMPLEMENTATION.md) to name the authorities for subject, actor and membership. Use [verifier profiles](03-cryptography/IMPLEMENTATION.md) to establish which evidence reaches that decision boundary. The [acceptance exercise](../../playground/iam/export/demo.py) requires Python 3 with the standard SQLite module and a SQLite build supporting UPSERT. The program creates an in-memory database with no external identity or storage dependencies.

Continue through [authentication](04-authentication/README.md) to establish fresh user and workload evidence, then [federation](05-federation/README.md) to follow issuer and audience constraints across trust domains. Use [authorization models](06-authorization/README.md) to combine roles, relationships and context into a resource decision. The [policy exercise](../../playground/iam/policies/demo.py) requires Python 3.9 or later.

Read [policy enforcement](07-enforcement/README.md) to see how databases and retrieval systems enforce access decisions. Then use [revocation](08-revocation/README.md) to set limits on the age of authorization data and the time it takes to stop access. The [revocation exercise](../../playground/iam/revocation/demo.py) requires Python 3.7 or later. Use [governance](09-governance/README.md) to supply and reconcile lifecycle facts across those enforcement paths. The [four capstones](10-capstones/README.md) depend on all preceding modules. Their [verification workbook](10-capstones/IMPLEMENTATION.md) ties the component exercises to the remaining deployment checks.

Continue to [Linux IAM](11-linux-iam/README.md) after the capstones. Apply [principal modeling](02-principals/README.md) and [authentication](04-authentication/README.md) to account lookup and credential establishment, then use [authorization](06-authorization/README.md) and [enforcement](07-enforcement/README.md) to trace Linux file and process access. Use [revocation](08-revocation/README.md) and [governance](09-governance/README.md) to reason about central provisioning, local caches and live tasks. The [Linux exercises](11-linux-iam/IMPLEMENTATION.md) use a glibc-based Linux system for observation and disposable VMs for system changes. The MAC, container and enterprise cases require the corresponding distro policy, runtime or identity infrastructure.

Continue to [Qubes OS](12-qubes-os/README.md) after Linux IAM. Use the [principal model](02-principals/README.md), [compartmentalization](06-authorization/README.md#63-compartmentalization--need-to-know) and [policy architecture](07-enforcement/README.md) to trace where guest credentials end and domain authorization begins. Apply [revocation](08-revocation/README.md) and [governance](09-governance/README.md) to retained data and remote administrative access. The [Qubes exercises](12-qubes-os/IMPLEMENTATION.md) require a dedicated Qubes 4.3 installation. Physical hardware is needed to test controller assignment and isolation.

## Cloud decision path

For [AWS IAM](13-aws-iam/README.md) start with [principal namespaces](02-principals/README.md), [signatures](03-cryptography/README.md), [authentication](04-authentication/README.md) and [federation](05-federation/README.md). Apply [authorization models](06-authorization/README.md) and [enforcement](07-enforcement/README.md) to a role exchange and an object read. Use [revocation](08-revocation/README.md) and [governance](09-governance/README.md) to test withdrawal. The [Linux](11-linux-iam/README.md) and [Qubes](12-qubes-os/README.md) cases supply host and operator isolation examples.

Run the [records provider](13-aws-iam/IMPLEMENTATION.md) with Node 26 and loopback access. The optional persistence exercise uses a fresh PostgreSQL 15+ database. The AWS comparison requires disposable accounts and scoped profiles. Organization and federation exercises have additional setup. See [verification scope](13-aws-iam/RESEARCH.md).
