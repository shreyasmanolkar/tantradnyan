---
title: "Authorization evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Authorization evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [Linux ACL semantics](https://man7.org/linux/man-pages/man5/acl.5.html) | Linux ACL access checks and masks. Other filesystems and ACL profiles can differ |
| [Bell–LaPadula technical report reference](https://cisre.egr.uh.edu/resources/reading-list/) and [Biba report](https://www.cerias.purdue.edu/apps/reports_and_papers/view/2834/) | Simplified lattice confidentiality and strict integrity comparisons. System models include additional properties and variants |
| [Executive Order 13526](https://www.archives.gov/isoo/policy-documents/cnsi-eo.html), [ICD 704](https://www.dni.gov/files/documents/ICD/ICD-704-Personnel-Security-Standards-and-Procedures-for-Access-to-SCI-2018-06-20.pdf), [Brewer–Nash (1989)](https://cgi.cse.unsw.edu.au/~meyden/3441/brewernash.pdf) | Public compartment and need-to-know requirements, and a formal history-based conflict model. The facility is fictional |
| [NIST RBAC](https://csrc.nist.gov/Projects/Role-Based-Access-Control), [NIST ABAC](https://csrc.nist.gov/pubs/sp/800/162/upd2/final), [Cedar semantics](https://docs.cedarpolicy.com/auth/authorization.html) | Roles, attributes and combining semantics. The hybrid combiner is specific to the reference platform |
| [Zanzibar (2019)](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/) and [OpenFGA concepts](https://openfga.dev/docs/concepts) | Relationship tuples, rewrites and published authorization architecture. Verify consistency guarantees for actual storage and deployment |

The runnable exercise verifies finite label and decision cases. Concurrent conflict selection, tuple consistency, and listing equivalence require deployment or integration evidence.
