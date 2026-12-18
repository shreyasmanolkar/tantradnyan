---
title: "Lab 8 — B2B2B Federation & Contextual Step-Up ABAC"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 8 — B2B2B Federation & Contextual Step-Up ABAC

[Lab index](README.md) · [Federation](../05-federation/README.md) · [B2B2B blueprint](../10-capstones/README.md)

## 1. Goal

Build a partner login for a single sponsored deal room. Establish that HRD selects a connection, OIDC verifies the person in that connection's namespace, and an expiring local grant provides room authority. Evaluate trusted network and device facts and require a fresh passkey event for selected requests. Constrain PDF release with server-side watermarking and current authority.

## 2. Scenario and threat model

Org B sponsors a partner from Org C for one T1 room. The same email may appear at other issuers. A guest may be off-network or have stale device posture, a forwarded address may be untrusted, and a grant may expire during document rendering. A watermark supports accountability after delivery. Access still depends on the application gate.

## 3. Design and build requirements

```text
Invitation / room -> HRD connection -> OIDC code + PKCE -> verified identity
                     -> active sponsor grant -> opaque room-bound session
PDF request -> trusted IP / posture -> fresh passkey if required
                     -> server render -> current grant check -> protected response
```

1. Apply [schema.sql](../../../playground/iam/labs/08-federation/schema.sql) on disposable PostgreSQL. Create one allowed federation connection and one sponsored grant for the external subject and intended room. Use a tenant-specific invitation or route for HRD. Pin issuer and endpoints in managed connection metadata.
2. Implement authorize and callback handlers. Store a digest of random state, initiating browser binding, nonce, S256 verifier, exact redirect, connection, scope and expiry. On callback reserve the transaction, validate issuer identification with the configured defense, redeem at the selected endpoint and verify OIDC signature, issuer, audience, time and nonce. Use the verified connection and subject to resolve the local grant. Consume once atomically and rotate the edge session. [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html)
3. Build a trusted network resolver. Read the transport peer or a header supplied solely by an authenticated proxy that replaces untrusted forwarding metadata. Normalize IPv4 and IPv6 and evaluate configured CIDRs with a vetted parser. Define a hard-deny network set, an accepted set, and an accepted group requiring step-up. Resolve device posture from an authenticated source, bind to session and device, and check expiry.
4. Use the Lab 1 browser integration to require a fresh, originally verified RP ceremony with UV. Store its method and subject binding. Map verified issuer AMR and ACR through an explicit table. This lab's fresh local passkey event satisfies its step-up policy through a bound record, rather than through a caller-supplied method string. Bind elevation to the session, room, action and recent authentication. [RFC 8176](https://www.rfc-editor.org/rfc/rfc8176.html), [RFC 9470](https://www.rfc-editor.org/rfc/rfc9470.html)
5. Wire [gate.mjs](../../../playground/iam/labs/08-federation/gate.mjs) to a maintained server-side PDF renderer. Render each page with an opaque viewer reference and request timestamp in a way that survives normal display and print. Prevent document content from accessing remote resources through the renderer. Stage bytes privately with a short TTL, then recheck the exact grant, room, network/posture and step-up evidence before writing a private, non-shareable response. Cache only under a policy that preserves recipient scoping. The executable reference uses a renderer adapter, not a PDF implementation.

## 4. Design problem

A design maps a verified email login directly to the room and caches a single watermarked PDF by room ID. Determine which proofs identify the connection and recipient, which grant must remain active through release, and what the cache would need to distinguish.

## 5. Verification cases

Run `node playground/iam/labs/08-federation/check.mjs`. It checks wrong issuer, one-time login state, missing step-up, successful bound step-up, cross-tenant denial, grant expiry, unexpected network, stale posture, and sponsor removal during rendering.

Use two synthetic issuers with matching email values and authorize only one external subject. Run real callbacks and verify that only the pinned connection and approved subject open the room. Test the trusted network resolver with representative IPv4/IPv6 ranges and untrusted forwarded values. In a test browser, use a passkey with user verification (UV) to complete step-up authentication. Reuse the evidence with another room or session and check that the service denies access. Render test PDFs for two recipients and check the watermark on each page and verify that each recipient can access only the PDF intended for them. OIDC, actual WebAuthn, CIDR adapters and PDF rendering were not executed here.

## 6. Reference solution and hardening checks

- Scope every lookup by tenant and connection, consume callback state once, and keep provider authentication separate from local grants.
- Expire sponsorship in the effect path and check assurance, network provenance and current device posture at release.
- Sandbox rendering, keep original files private, and audit recipient and output references. A watermark can be removed or bypassed by copying content and supplies no independent access restriction.
- Revoke sessions on sponsor removal, rehearse partner key rotation and ensure cache contents cannot cross users, rooms or tenants.
