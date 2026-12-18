---
title: "Lab 5 — Secure AI & Pre-Filtered RAG Pipeline"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 5 — Secure AI & Pre-Filtered RAG Pipeline

[Lab index](README.md) · [Retrieval and enforcement](../07-enforcement/README.md)

## 1. Goal

Build a retrieval pipeline whose candidate universe is the set of document versions the verified principal can read. Prove that ranking, loading chunks, generating an answer, and starting a response each obey the disclosure boundary. A citation provides evidence only when it references authorized source text and supports what the response says.

## 2. Scenario and threat model

Two legal clients use the same search service. Even within one tenant, a matter wall excludes some records. An untrusted caller supplies a question or query vector. A stale index may still list withdrawn sources, a misconfigured retriever can return another tenant's IDs, and a model can invent a citation. Trust the current policy authority and authenticate the service that loads content. Treat documents and model output as untrusted inputs.

## 3. Design and build requirements

```text
Ingest -> canonical tenant/document/version -> chunk + embed -> scoped index
Caller -> verify principal -> PDP resolves authorized versions -> exact rank
                    -> load current authorized chunks -> buffered generation
                    -> verify excerpts + release revision -> send
```

1. Create a disposable PostgreSQL database with pgvector and apply [schema.sql](../../../playground/iam/labs/05-rag/schema.sql). It uses three-dimensional vectors so fixtures can be chosen by inspection. A real index fixes its embedding dimension and records the model version. Register source document and version before persisting chunks, and write chunk IDs, ordinal, embedding and body under that identity. Assign classification and matter metadata from the records system.
2. Use a non-owner role with no RLS bypass and bind verified tenant context transaction-locally as in Lab 2. Resolve the authorized document-version set under the Lab 4 graph and current wall state. Empty scope yields no retrieval. Bind that set at the query interface using typed parameters.
3. Execute [retrieve.sql](../../../playground/iam/labs/05-rag/retrieve.sql). It materializes only authorized candidates, then applies exact distance ranking and a bounded limit. Pair ID and version arrays and reject shape mismatches before querying. Returned IDs and not scores or contents are the next stage's inputs. If adding approximate search, document where filtering happens inside the chosen engine and compare sparse-scope recall to the exact baseline. pgvector can apply filters after approximate index scanning internally, so this lab uses exact ranking for the before-ranking guarantee. [pgvector Filtering](https://github.com/pgvector/pgvector#filtering)
4. Implement the adapters in [pipeline.mjs](../../../playground/iam/labs/05-rag/pipeline.mjs). The loader rechecks current access and exact identity before returning any text to the model. The model adapter returns only a source ID and quoted excerpt per response item. The gate validates every item, buffers output, and sends only verified excerpts. For free-form synthesis, add checked claim-to-source support and policy review before disclosure.
5. Revalidate the authorization revision at release. Implement the send adapter as the PEP, with release fencing when revocation must be ordered against the effect. For streaming a validated response, bound and recheck active delivery according to policy. Avoid releasing model tokens before verification.

## 4. Design problem

A proposal fetches a global top K, passes it to a reranker, and removes inaccessible source IDs only when rendering citations. Trace every component that can observe the result, then mark the first disclosure and the first point where authorized-only ranking becomes impossible with the remaining data.

## 5. Verification cases

Run `node playground/iam/labs/05-rag/check.mjs`. The executable model checks scope propagation, cross-tenant rejection, unavailable authorized content, fabricated quote, unknown source, and a late revision change. Verify that only the positive fixture emits output.

In PostgreSQL, seed an eligible R7 embedding far from the query and ineligible T2 and same-tenant other-matter vectors at distance zero. With limit one, the returned ID must be R7. Repeat with a scope that contains only a newer version, a tenant context absent, and a wall removed during generation. Inspect the model input, response body, logs and exposed counts. pgvector and actual model integration were not exercised here.

## 6. Reference solution and hardening checks

- Use the same tenant and matter rules for ingestion, ranking, load, prompt, cache, citation and export paths.
- Keep source identity versioned and confirm current authority before reading body text. Never use vector metadata as the only authority.
- Keep model output buffered until verified. For source-grounded answers, evaluate actual claim support and redact under local policy.
- Test approximate recall and latency separately from access guarantees. Bind retrieval and delivery to observed policy revisions and measure the stale-output window.
