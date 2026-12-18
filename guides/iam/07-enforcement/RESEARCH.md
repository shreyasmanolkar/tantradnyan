---
title: "Enforcement evidence and review notes"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Enforcement evidence and review notes

[Chapter](README.md) · [Implementation](IMPLEMENTATION.md) · [Review](../REVIEW.md)

| Evidence | Claim boundary |
| --- | --- |
| [NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) | Related decision and enforcement roles. PAP in this guide refers to policy authoring |
| [PostgreSQL 18 row security](https://www.postgresql.org/docs/18/ddl-rowsecurity.html) | Policy combination, default denial and bypass conditions. Runtime-role and pooler behavior require integration tests |
| [pgvector filtering](https://github.com/pgvector/pgvector#filtering) and [Qdrant filtering](https://qdrant.tech/documentation/search/filtering/) | Product-specific search constraints. Recheck index behavior with the chosen release and data distribution |
| [NIST SP 800-88 Rev. 2](https://csrc.nist.gov/pubs/sp/800/88/r2/final) | Cryptographic erasure and sanitization scope. Actual plaintext and key custody determine recoverability |

Independent review is pending. Test database row-level security (RLS) and verify that access checks hold throughout retrieval.
