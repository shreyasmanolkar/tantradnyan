---
title: "Access-decision evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Access-decision evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [NIST SP 800-162](https://csrc.nist.gov/pubs/sp/800/162/upd2/final) and [SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) | Decision inputs and explicit trust boundaries. The chapter's combining rule is specific to the example |
| [NIST SP 800-63-4](https://pages.nist.gov/800-63-4/sp800-63.html) and [SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) | Digital identity assurance and control families. The five As organize the teaching sequence |
| [RFC 9110 §§15.5.4–15.5.5](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.4) | HTTP status semantics and permitted 404 concealment. Timing and cache equivalence require deployment tests |
| [SQLite transactions](https://www.sqlite.org/lang_transaction.html) and [foreign keys](https://www.sqlite.org/foreignkeys.html) | Local serialization and referential integrity used in the exercise. Delivery and revocation coordination require additional enforcement |

Independent review should trace privilege changes and failover through a specific deployment and validate the threat model there. The physical examples illustrate access patterns using fictional records.
