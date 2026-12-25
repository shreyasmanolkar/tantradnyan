---
title: "Module 13. AWS IAM from request signing to resource enforcement"
status: review
topic: "Cloud identity, authorization and decision enforcement"
audience: "Engineers who know HTTP, SQL, TypeScript and the IAM decision and effect model"
technical_scope_as_of: "2026-12-25. Commercial AWS partition, IAM policy version 2012-10-17, regional STS and the local records provider."
asd_ste_reference: "Issue 9 (January 2025), inherited from the IAM guide for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent AWS and implementation review, sandbox comparison and distributed failure tests pending"
---

[Master index](../README.md) · [Module 12](../12-qubes-os/README.md) · [Architecture](README.md) · [Implementation](IMPLEMENTATION.md) · [Evidence](RESEARCH.md)

# Module 13. AWS IAM from request signing to resource enforcement

Ada can approve an export in T1. Should her laptop be able to fetch `T1/R7` directly from storage? If a worker can fetch it, can someone move that worker into a different tenant by changing one tag? What happens to a download already in flight when Ada leaves?

This chapter assumes you can follow [acceptance and delivery](../01-axioms/IMPLEMENTATION.md), [delegation](../02-principals/IMPLEMENTATION.md) and [policy enforcement](../07-enforcement/README.md). You will identify the caller AWS sees, derive every required permission for a request, and build a service that can defend its decision at the point of use. Work through 13.1–13.11 before the [build](IMPLEMENTATION.md). Use 13.12–13.21 to onboard services and operate a fleet. Return to 13.29 to test the design. Commercial AWS, ordinary member accounts and regional calls form the baseline. A complete S3 protocol implementation, customer application login and specialized partition rules need separate specifications.

**Evidence convention.** AWS links describe vendor contracts. An observation gives an experiment and expected result. An inference explains a design pressure. A proposal belongs to the independent platform. [Research notes](RESEARCH.md) record where the evidence ends.

## 13.1 What must a cloud service protect?

A records facility can check Ada's badge at reception and still require a custodian to approve removal of a particular box. In AWS the custodian may be a storage service owned by another account. A directory can tell it that Ada works in Legal. Only the service knows which object a path resolves to, who owns it and which operation will release bytes.

AWS Identity and Access Management (IAM) maintains account identities, trust relationships and policies, and supports authentication and authorization of service requests. Authentication binds evidence to a caller. Authorization evaluates that caller's proposed action on a specific resource under current conditions. An identity provider (IdP) can establish employment and login assurance. The service still needs a rule for `s3:GetObject`. Enterprise provisioning, approval and access certification supply and review those inputs. [How IAM works](https://docs.aws.amazon.com/IAM/latest/UserGuide/intro-structure.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)

Role-based access control (RBAC) groups job permissions. Attribute-based access control (ABAC) compares facts such as project tags. AWS uses a policy language that can express both, plus direct grants and explicit prohibitions. A role can represent one task shared by a thousand workloads. One role per job cannot by itself distinguish T1's R7 from T2's R7. A tenant comparison can, provided an independent authority owns both labels. [IAM tutorial: Define permissions to access AWS resources…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_attribute-based-access-control.html)

An AWS account owns identities and resources and provides a default administrative boundary. Separate accounts give production and development different administrators and policy scopes. Explicit trust can cross that boundary. An organization controls selected operations across accounts. Within one account, T1 and T2 still need application or resource isolation. In our export, the application must retain the second approval, purpose and destination check even when storage allows a read. [Terminology and concepts for AWS Organizations](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)

A concrete division of responsibility prevents a common design error. If the same durable login can create the approval, run the worker and edit its permission, the storage permission cannot preserve separation of duties. Separate the permission to approve in the application, the authority to issue a worker session and the data grant evaluated by storage. The clone will enforce each through its own request.

## 13.2 Follow one request through the platform

AWS documents one IAM control plane for commercial Regions in US East (N. Virginia). It propagates configuration to independent regional data planes distributed across Availability Zones. Plan for eventual consistency. A successful policy edit confirms the management operation. A later read in each serving Region tests visibility. Use regional STS endpoints and pre-provision recovery roles so recovery can start while writes are impaired. [Resilience in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/disaster-recovery-resiliency.html) [Manage AWS STS in an AWS Region](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_enable-regions.html) [Troubleshoot IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html)

```mermaid
flowchart TD
  Admin[Administrator] -->|write| IAM[Global IAM identities and policies]
  IAM -->|propagate| Region[Regional IAM data plane]
  IdP[Identity provider or AWS caller] --> STS[STS checks trust and issues credentials]
  Region --> STS
  STS --> Client[SDK with session credentials]
  Client -->|signed request| Service[Service endpoint]
  Service --> Auth[Verify request and resolve session]
  Region --> Auth
  Auth --> Context[Caller plus action and target facts]
  Service -->|object owner and resource policy| Context
  Org[Organization constraints] --> Decision[Evaluate applicable policy]
  Region --> Decision
  Context --> Decision
  Decision --> Gate{Service enforcement}
  Gate -->|allow| Object[Read R7]
  Gate -->|deny| Error[Stop]
  Gate --> Trail[Configured CloudTrail events]
  IAM --> Trail
  STS --> Trail
```

Read the arrows as dependencies. First the caller acquires credentials. A service authenticates a signed request, maps the API operation to permission checks and supplies resource and environment facts. IAM evaluation considers applicable policies. The service enforces the result and any extra service checks. For example, serving an encrypted object may also require access to a KMS key. Anonymous operations skip credential resolution where supported. CloudTrail coverage depends on event type and settings. [How IAM works](https://docs.aws.amazon.com/IAM/latest/UserGuide/intro-structure.html) [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) [Understanding CloudTrail events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-events.html) [Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html)

**Observation to reproduce.** Capture the ARN from `GetCallerIdentity` before and after role assumption. Read a known fixture, withdraw its grant and record the first sustained denial. Distinguish the two credentials, endpoint and object version. A delay alone cannot identify which replica or cache supplied a decision. **Inference.** A high-volume read path benefits from local policy information. Section 13.25 chooses its own delivery protocol. [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html) [Resilience in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/disaster-recovery-resiliency.html)

## 13.3 Which principal does the service see?

Use account A `111111111111` and account B `222222222222`. Store IDs as strings. An Amazon Resource Name (ARN) names something within a partition. The name, the durable identity behind it, the effective session and the human accountable for it can all differ. [IAM identifiers](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)

| Entity | Authority and lifetime | What the service can match |
| --- | --- | --- |
| Account | Owns a namespace. The account principal delegates to that account | `arn:aws:iam::111111111111:root` in Principal or the account ID allows the account to delegate. It covers more than the root login |
| Root user | Account authority with exceptional recovery and administration powers | Root credentials identify the account owner. Restrict recovery and use centralized member-root management where configured. An `aws:PrincipalArn` equality check on the root ARN selects root |
| IAM user | Account-managed durable identity. May have password and access keys | `arn:aws:iam::111111111111:user/legal/Ada` and a unique user ID |
| IAM group | Same-account collection of users, with shared grants | Expand membership into user policies. A group cannot sign or appear as a principal |
| IAM role | Durable trust and permission configuration, no standing user password or access key | `arn:aws:iam::222222222222:role/export/Reader`. Trust selects eligible assignees |
| Assumed-role session | STS issues credentials for one assumption | `arn:aws:sts::222222222222:assumed-role/Reader/job7`. For this request `aws:PrincipalArn` is the IAM role ARN. Session name can recur |
| Federated user | External human or workload can enter through role federation. STS also has a specific federated-user kind | `GetFederationToken` produces `arn:aws:sts::111111111111:federated-user/Ada`. A SAML role session uses the assumed-role form |
| External provider | Registered SAML or OIDC issuer supplies evidence | Trust names a provider ARN and conditions on claims. An assertion subject needs issuer scope |
| Identity Center user | Workforce directory entry with group or individual assignments | Account access usually appears as a session of a provisioned role. Preserve directory identifiers for attribution |
| Service principal | AWS service acting in its own capacity | `lambda.amazonaws.com` in a role trust. Inspect regional service names for opt-in Regions |
| Service role | Customer authorizes a service to assume a role | Code runs with the execution role's session. Distinguish the creator, service and runtime |
| Service-linked role | Linked service defines trust and permitted use | Service controls much of the lifecycle. Follow its deletion prerequisites |
| Workload | A task, VM, pod or function that obtains credentials | Many instances may share a role. Resolve instance or task provenance separately |
| Anonymous | Unsigned operation supported by a public endpoint | Requires an applicable public path. Public access controls can still block it |

[Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_terms-and-concepts.html) [Create a service-linked role](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create-service-linked-role.html) [What is IAM Identity Center?](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html) [AWS account root user](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_root-user.html) [GetFederationToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetFederationToken.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)

AWS can translate a named role principal in a trust policy into its unique principal ID. Delete and recreate Reader and the old relationship breaks, even if the ARN text returns. Inspect unresolved principal IDs and reapprove the new binding. An ARN string in a condition such as `aws:PrincipalArn` can match a replacement. Choose deliberately between follow-the-name and bind-to-this-incarnation. In the clone keep a tombstone, a new ID on recreation and the actor chain on each issuance. [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)

## 13.4 From authentication evidence to a caller

An IAM user can sign in to the console with an account identifier, user name and password. A virtual authenticator or hardware time-based one-time password device adds a code. A WebAuthn passkey or hardware security key binds a public-key ceremony to a relying party. Protect enrollment and recovery as carefully as login. For workforce access, let the upstream IdP enforce step-up and map that assurance through the configured federation profile. A federated request may lack `aws:MultiFactorAuthPresent`. Check which evidence reaches the target. [AWS Multi-factor authentication in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html) [What is IAM Identity Center?](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html)

Programmatic access uses a credential provider. A long-lived access key ID selects a secret and user. With temporary credentials the client must also send a session token. The verifier checks the proof, scope, time, active credential and token binding before populating principal facts. Signing proves possession by someone with key material. A copied key produces the same evidence. [AWS Signature Version 4 for API requests](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html) [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html)

- A SAML 2.0 IdP issues a signed assertion to the configured audience. STS checks the provider and role pairing before issuing a session. A browser can enter through federation. [AssumeRoleWithSAML](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html)
- An OIDC workload presents a web identity token. Bind issuer, audience and subject to one role. An assertion accepted by the application's own API may have the wrong audience for STS. [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [OIDC federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_oidc.html)
- A workload provider refreshes credentials on behalf of a process. A service can also call as itself, assume a service role or forward the original identity in a supported forward access session. Check service context before writing network restrictions that would block a mediated call. [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html) [IAM roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html)

## 13.5 Reproduce Signature Version 4

Take the [proof model](../03-cryptography/README.md) and bind the evidence to the precise HTTP operation. Hashing the body identifies its bytes. A keyed hash (HMAC-SHA256) also requires a shared secret. A key derived for one day, Region and service limits where that derived value can sign. TLS protects the request and response in transit. [AWS Signature Version 4 for API requests](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html) [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html)

```mermaid
sequenceDiagram
  participant P as Credential provider
  participant C as Client
  participant V as Service verifier
  participant E as Enforcement
  P->>C: Key ID, secret, optional token and expiry
  C->>C: Encode target and hash bytes
  C->>C: Derive scoped key and MAC string to sign
  C->>V: TLS request with signed headers
  V->>V: Resolve key and token, check time and reconstruct proof
  V->>E: Authenticated session and bound operation
  E->>E: Check policies and object version before release
```

1. Freeze method, authority, path, query, headers and payload bytes before signing. Encode UTF-8 bytes with uppercase percent escapes, spaces as `%20` and unreserved `A-Z a-z 0-9 - . _ ~` intact. Preserve S3 object slashes, repeated separators and path semantics. Other services can require path normalization or double encoding.
2. Encode query names and values separately, keep empty values as `name=`, and sort encoded pairs by name then value. Lowercase header names, sort, trim values, collapse internal whitespace and join repeated values with commas according to the signing profile. Sign the host, required Amazon headers and all headers whose integrity the operation needs. Exclude hop-by-hop fields proxies mutate.
3. Join method, canonical URI, canonical query, canonical headers, semicolon-separated signed names and lowercase hex payload SHA-256 with LF. Each canonical header ends with LF, so an empty line precedes the names. Empty content still has a digest. Use `UNSIGNED-PAYLOAD` only under a supporting service profile, with the corresponding loss of body binding.
4. Build four LF-separated lines from `AWS4-HMAC-SHA256`, UTC timestamp, `YYYYMMDD/region/service/aws4_request` and the hex SHA-256 of that canonical request. Use the timestamp's UTC day. Starting with `AWS4` concatenated with the secret, compute successive HMACs over day, Region, service and `aws4_request`. Feed raw digest bytes into each next step. HMAC the four lines with the result and hex-encode the final digest.
5. Send the credential ID with scope, signed names and signature in `Authorization`. Follow the service rule for `X-Amz-Security-Token` with temporary keys. Reconstruct the same request at verification. Require the expected service and Region, required headers, valid session and acceptable timestamp. Compare equal-length digests in constant time. Verify the bytes that reach the handler. [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html) [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html)

Run the [complete TypeScript example](../../../playground/iam/aws/sign.ts) with `node playground/iam/aws/sign.ts`. Compare the S3 example's range, empty query and body digest. A proxy that changes the signed host or encodes a space as `+` changes the proof. Diagnose signature errors by comparing sanitized canonical inputs, clock synchronization, region and token presence. After authentication, the bucket can still explicitly deny the operation. [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html) [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)

A presigned URL moves the algorithm, credential scope, date, lifetime, signed names and possibly security token into the query. Canonicalize before appending `X-Amz-Signature`. Treat the result as a transferable capability. Redact complete URLs from telemetry. S3 checks validity when a download starts. Temporary key expiry can cut the URL lifetime short. A valid signature can be replayed during its acceptance window. Limit skew, use short expirations and enforce an operation ID or single-use transaction for sensitive effects. [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

## 13.6 Issue a temporary identity

Security Token Service (STS) returns an access key ID, secret access key, opaque session token and expiration. The provider holds the set together, schedules refresh before expiry with jitter, swaps the complete set and discards the old one. A token paired with a different secret fails validation. Limit concurrent refreshes per process. When refresh fails, honor expiry and surface a credential error. [Use temporary credentials with AWS resources](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_use-resources.html) [AWS STS Regions and endpoints](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_region-endpoints.html)

| Operation | Input proof and admission | Result and limit to check |
| --- | --- | --- |
| `AssumeRole` | Signed AWS request, role trust and any caller-side grant required. Check MFA serial and code where required | Role session. Ordinary requests start at 900 seconds and can run up to the configured role maximum of 1–12 hours. Chaining a role through a role session caps the new session at one hour |
| `AssumeRoleWithSAML` | Provider assertion with intended role, audience, valid times and matching trust | Role credentials limited by the applicable duration and assertion session end |
| `AssumeRoleWithWebIdentity` | Trusted provider token, audience and subject. No preexisting AWS access key needed | Role session. Check the role maximum and avoid sensitive personal data in the logged subject |
| `GetSessionToken` | Sign with long-term IAM user credentials, optionally adding MFA. Authentication operation | Same user's authority with temporary credentials. IAM API access needs MFA and STS calls are limited to AssumeRole and GetCallerIdentity |
| `GetFederationToken` | Broker signs using long-term credentials and supplies a federated name and scoped policy | Federated-user session. Plan for an explicit session grant for identity-derived access. IAM and STS API restrictions apply, with the GetCallerIdentity exception |
| `GetCallerIdentity` | Send a signed request. No permission grant required, even with an explicit deny of this call | Account, ARN and user ID. Use a separate operation to test access to data |

[AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [AssumeRoleWithSAML](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html) [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) [GetFederationToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetFederationToken.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)

```mermaid
sequenceDiagram
  participant A as Development caller
  participant S as Regional STS
  participant T as Production role
  participant B as Object service
  A->>S: Signed AssumeRole with name, tags and requested duration
  S->>S: Authenticate caller and check caller side
  S->>T: Evaluate trust, conditions and tag permissions
  T-->>S: Admit or deny
  S-->>A: Temporary key pair, token, expiry and assumed role ID on success
  A->>B: New signed GetObject with token
  B->>B: Evaluate production session against current object and controls
  B-->>A: Object or denial
```

A supplied session policy narrows role-derived grants. It cannot add a new identity permission. Compression of policies and tags has a separate packed-size limit. Track `PackedPolicySize` when an otherwise valid request stops fitting. Session tags can override same-key role tags. Mark only approved keys transitive across role chains. A conflicting inherited key can fail issuance. `SourceIdentity` persists through supported chains once set. Require `sts:SetSourceIdentity` and bind the input to authenticated data. The role session name is caller-selected unless constrained. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html)

To test freshness, change the trust rule and compare a new issuance with a read using an existing session. Trust controls issuance. Active sessions can continue until expiry unless a relevant authorization rule blocks them. Apply [Module 8's stop-time test](../08-revocation/IMPLEMENTATION.md) to each capability in the chain. [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) [Disabling permissions for temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html)

### Choose the exchange and control refresh

For direct IAM user MFA a signed GetSessionToken request can supply a hardware or virtual code. Check the resulting session for the required factor evidence. For a role, record the assumption time and use the role's configured maximum. AWS ordinarily defaults AssumeRole to one hour. Its response includes the assumed role identifier and credentials plus optional source identity and packed-policy information. Verify the requested Region is enabled and the relying service receives the returned token intact. The AWS token's internal format is opaque to the client. [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Manage AWS STS in an AWS Region](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_enable-regions.html)

For a partner trust use a customer-specific external ID. For a human audit trail require a stable source identity authorized by trust. For a dataset restriction pass a session policy, then still test direct resource paths. For a tenant mapping admit only the approved session tag value. These controls answer different questions. An external ID does not establish MFA. An approved tag cannot extend a session's expiration. Test each rejection before combining them. [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html)

## 13.7 Delegate without giving away the caller's identity

A customer in B hires A to measure usage. A runs a metering service for many customers. If A selects B's role solely from a customer-supplied ARN, another customer can induce the service to read B's data. This is the confused deputy problem. A assigns a distinct external ID to B, binds it to B's authenticated customer record and supplies it when assuming B's role. B checks it in trust. The ID can be visible to role readers. It supplies routing context, with A's authentication supplying the proof. [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html)

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {"AWS":"arn:aws:iam::111111111111:role/Meter"},
    "Action": "sts:AssumeRole",
    "Condition": {
      "StringEquals": {"sts:ExternalId":"customer-b-7"},
      "StringLike": {"sts:RoleSessionName":"meter-*"}
    }
  }]
}
```

```mermaid
flowchart LR
  Customer[B tenant record] -->|lookup| Meter[A Meter role]
  Meter --> Caller[A permits sts AssumeRole on B Usage]
  Meter --> Trust[B trusts Meter with customer ID]
  Caller --> Joint{Both pass}
  Trust --> Joint
  Joint -->|yes| Session[B Usage session]
  Joint -->|no| Stop[No credentials]
  Session --> Use[B permits only reading the usage report]
```

A attaches an identity allow for `sts:AssumeRole` on `arn:aws:iam::222222222222:role/Usage`. B installs the trust above and grants Usage only `s3:GetObject` on its report. Lose either side and issuance fails. Remove the object allow and issuance still succeeds, but the read fails absent another grant. Caller permissions do not travel into the new session. Trace chain members with immutable source identities and session IDs. For staff roles require approved MFA evidence and restrict `sts:SourceIdentity` and `sts:RoleSessionName`. Authorize `sts:TagSession` separately and restrict both the keys and values. [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html)

`iam:PassRole` is a permission checked during an operation such as creating a function with an execution role. The creator needs the service action and permission to pass that same-account role. Scope by role ARN and `iam:PassedToService`. The role must trust the service for successful use. Record the role in the parent API event. Some services accept a configuration that later fails at runtime. A service acting on behalf of an AWS resource may support `aws:SourceAccount` and `aws:SourceArn`. Bind them to the expected source when available to prevent another customer from selecting the deputy. [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html) [Defining Lambda Event Function permissions with an…](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)

## 13.8 Read an IAM policy as a program

Suppose a worker in T1 may read records under its own prefix, over TLS, from an approved network. Bind tenant identity at issuance. This identity policy assumes a direct IPv4 request and an S3 bucket with bucket-owner-enforced ownership. [Grammar of the IAM JSON policy language](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_grammar.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadTenant",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::example-records/${aws:PrincipalTag/Tenant}/*",
      "Condition": {
        "Bool": {"aws:SecureTransport":"true"},
        "IpAddress": {"aws:SourceIp":"192.0.2.0/24"}
      }
    },
    {
      "Sid": "Hold",
      "Effect": "Deny",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::example-records/T1/hold/*"
    }
  ]
}
```

Evaluate a GET from `192.0.2.8` for `T1/R7`. The trusted tag supplies `T1`. Both tests pass. The first statement grants a possible path. Moving the key to `T1/hold/R7` matches both statements and the deny wins. Moving the request behind a VPC endpoint can remove the public source IP. Review the endpoint and VPC context before admitting that path. A list request asks about the bucket, so it needs a separate action and prefix constraint. [Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html) [Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html)

| Construct | Parse and type rule | Consequence |
| --- | --- | --- |
| Version, Id, Statement | Prefer language `2012-10-17`. Id is an optional policy identifier where supported. Normalize one statement or a nonempty array | Distinguish grammar version from the active managed policy revision |
| Sid, Effect | Optional statement label under the policy kind's rules. Require Allow or Deny | Store source position even if Sid is absent |
| Principal or NotPrincipal | Resource or trust context selects AWS, Service, Federated or supported canonical IDs. Identity policies derive subject from attachment | A named account delegates. A wildcard can include anonymous callers. Deny with NotPrincipal interacts badly with boundaries. Prefer a scoped ARN comparison where appropriate |
| Action or NotAction | One name or a set. Compare namespace and verb case-insensitively with `*` and `?` patterns | Complement ranges over actions applicable to selected resources. Allow with a complement can admit new actions as services evolve |
| Resource or NotResource | ARN pattern or array, or `*` where required. Trust gets its role from attachment | Deny outside a resource set can cover other services if Action is broad. Scope both dimensions |
| Condition | Operator to context key to literal or values | All operator blocks and different keys must hold. Expand variables only at allowed positions |

[Grammar of the IAM JSON policy language](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_grammar.html) [Action](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_action.html) [NotAction](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notaction.html) [Resource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html) [NotResource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notresource.html) [NotPrincipal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notprincipal.html) [Version](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_version.html)

An operator supplies a type and relation. Combine matching positive alternatives with OR. Negated comparisons generally require none of the alternatives to match. For multivalued request keys choose an explicit quantifier. Treat an absent key as distinct from false and the empty string. [Conditions with multiple context keys or values](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-logic-multiple-context-keys-or-values.html) [Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html)

| Expression | Input experiment | Result |
| --- | --- | --- |
| `StringEquals`, `StringLike` | `T1` against `t1` and `T*` respectively | false, true. Use StringEqualsIgnoreCase only for case-insensitive identifiers |
| `NumericLessThanEquals` | MFA age 300 against 300 | true. Enforce a valid numeric representation |
| `DateGreaterThanEquals` and `DateLessThan` | UTC instant at the upper end of a half-open window | false for the conjunction |
| `Bool` | Transport key absent, test false | false. Absence cannot prove an insecure connection |
| `IpAddress`, `NotIpAddress` | IPv6 client against IPv4 range | Outside. Model both address families and mediated requests |
| `ArnLike`, `ArnEquals` | Compare a source ARN with partition, account and resource pattern | Use ARN operator matching rules. Bind account where the ARN omits it |
| `Null` with `"false"` | Key absent | false. Tests presence of a non-null value |
| `ForAnyValue:StringEquals` | Requested keys Tenant and Cost, permitted Tenant | true. One matching key leaves Cost unchecked |
| `ForAllValues:StringEquals` | Same inputs, then absent list | false, then true. Add a presence test and explicitly require each mandatory tag |
| `StringNotEquals` | Department missing against Legal | true. Negated operators can match missing facts |
| `StringEqualsIfExists` | Missing service-specific key | true. A negated IfExists test in a Deny can also deny missing keys |

A variable such as `${aws:username}` needs a single-valued fact. An assumed role usually lacks that key. A missing substitution without a usable default can eliminate the intended match. Supply an independently governed principal tag for workforce and workload sessions. Treat malformed input and unsupported operators as installation errors. Silently dropping a malformed Deny could release a held record. [IAM policy elements: Variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html) [Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)

## 13.9 Design the evaluator around a trusted request

[Module 7](../07-enforcement/README.md) calls the enforcer a policy enforcement point (PEP) and the decider a policy decision point (PDP). A provider should send a typed operation through this boundary. Here is the proposed internal request after verification. Identifiers are synthetic.

```json
{
  "actor": {"issuer":"corp","subject":"42"},
  "principal": {"kind":"roleSession","id":"S7","roleId":"R2","account":"B"},
  "action":"s3:GetObject",
  "resource":{"arn":"arn:aws:s3:::example-records/T1/R7","owner":"B","generation":12},
  "context":{"aws:PrincipalTag/Tenant":"T1","aws:SecureTransport":true},
  "environment":{"region":"us-west-2","path":"public","time":"2026-12-25T10:00:00Z"},
  "session":{"issued":"2026-12-25T09:59:00Z","expires":"2026-12-25T10:14:00Z","tags":{"Tenant":"T1"}},
  "accounts":{"caller":"B","target":"B"},
  "organization":{"callerPath":["root","work","B"],"resourcePath":["root","work","B"]},
  "revisions":{"catalogue":4,"identity":27,"resource":9,"organization":6}
}
```

The issuer owns actor evidence. The credential registry supplies the session and account. The router supplies the action. The object store resolves the owner and generation. A trusted ingress supplies time, transport and peer context. The organization service resolves both paths. Keep an unavailable dependency distinct from a known absent key. An outage of the tag provider must never satisfy a missing-tag exception. [Processing the request context](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-reqcontext.html)

```mermaid
flowchart TD
  Doc[Policy document] --> Parse[Parse and validate by kind]
  Parse --> IR[Versioned statements and indices]
  Req[Verified operation] --> Facts[Build typed facts and required checks]
  Facts --> Set[Discover policy sources for both accounts]
  IR --> Set
  Set --> Good{Complete and fresh}
  Good -->|no| Fail[Indeterminate and block]
  Good -->|yes| Match[Match actor action resource conditions]
  Match --> Deny{Applicable explicit deny}
  Deny -->|yes| Block[Deny]
  Deny -->|no| Limits{Organization and path checks}
  Limits -->|fail| Block
  Limits -->|pass| Grants{Valid grant route for every check}
  Grants -->|no| Default[Implicit deny]
  Grants -->|yes| Allow[Allow subject to effect checks]
  Allow --> Audit[Restricted explanation and event]
  Block --> Audit
  Default --> Audit
  Fail --> Audit
```

1. At registration, cap bytes, nesting, list sizes and pattern expansion. Reject duplicate JSON members before conversion into ordinary maps. Check grammar by policy kind, mutually exclusive elements, service support, value cardinality and policy variables. Separate hard errors from lint warnings such as a legal but ineffective resource. Preserve submitted bytes and a typed syntax tree. [Grammar of the IAM JSON policy language](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_grammar.html) [Validate policies with IAM Access Analyzer](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html)
2. Normalize singletons into arrays. Resolve bound principal IDs. Compile action and resource patterns separately. Index by policy kind, owner, attachment and action prefix. Include a fallback index for complements and wildcard selectors. Keep original case for case-sensitive values. Pin the action catalogue with the compiled revision.
3. At evaluation, enumerate all checks, including dependent actions. Gather direct, group and role attachments, session policy, boundary, trust or resource policy, organization paths and endpoint restrictions. Match each statement against the same facts. Classify a matching grant by how it targets the caller. A single Boolean for all matching resource statements loses this information.
4. Return a decision, requirement list, matched revisions and statement locations, rejected grant paths and expiry. Retain the detailed explanation for authorized analysts. Return a request ID and limited reason to the caller. List operations must constrain every disclosed item and continuation token.

```text
evaluate(operation, snapshot):
  if incomplete(snapshot) or unsafe(operation): return Indeterminate
  for check in provider.expand(operation):
    hits = matchAll(discover(check, snapshot), check)
    if hits.explicitDeny: return Deny(check, hits.denyIds)
    if ceilingFails(check, hits): return Deny(check, "ceiling")
    if check.crossAccount:
      ok = callerDelegation(hits) AND ownerConsent(hits)
    else:
      ok = any(route.permits(hits) for route in allowedRoutes(check))
    if not ok or not provider.extraChecks(check, hits): return Deny(check, "missing path")
  return Allow(operation, snapshot.revisions, earliestExpiry)
```

This is a reference algorithm. For standard AWS routes use the next two sections. A compatible implementation needs a service profile for each exception, differential tests and a policy-language conformance suite. The [executable subset](IMPLEMENTATION.md) rejects constructs outside its profile. The [decision fixtures](RESEARCH.md) distinguish the two.

### Treat every policy as an input to a particular check

For the export, start with a statement selector for the particular worker and bucket. Expand the role from the session, resolve the object owner, read the current attachments, and find every applicable organization node. Write down one reason a statement could fail to match before running the simulator. A missing selector in a policy type that requires it is an installation error. A well-formed selector for a different actor simply misses this request.

## 13.10 Discover applicable policies

Ask who can write each grant and who can constrain it. Attachment location determines discovery. A managed policy can affect many targets with one default-version change. Inventory those targets before switching. [Policies and permissions in AWS Identity and Access…](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html) [Managed policies and inline policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_managed-vs-inline.html) [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)

| Source | Discovery and contribution | Operational trap |
| --- | --- | --- |
| Identity-based | Union user and IAM group attachments, or use the assumed role's policies. Inline documents live with their owner. AWS manages AWS-managed policies. Customers control versions of their own managed documents | Replacing a shared default changes every attachment. Snapshot prior content and test representative callers |
| Resource-based | Owner selects a principal on a bucket, SQS queue, SNS topic, Lambda function or other supported resource | An S3 object needs an object ARN. An SNS subscription may also need queue consent for delivery |
| Role trust | Resource policy on the target role controls issuance | Reading its permission policy cannot tell you who can obtain a session |
| Permissions boundary | Managed policy caps identity-derived permissions of a user or role | A boundary alone grants nothing. Review direct resource grants separately |
| Session policy | Inline or managed scope supplied at issuance restricts session authority from the identity | Check whether the resource names the session itself |
| Service control policy (SCP) | Organizations constrains covered principals in member accounts | An allowed service still needs a grant. Management account principals and service-linked roles have exemptions |
| Resource control policy (RCP) | Organizations constrains access to supported member resources, including requests by external callers | Scope depends on supported service and resource. A mandatory full-access baseline remains attached |
| VPC endpoint policy | An additional check when traffic traverses an endpoint supporting policies | A different network route may avoid it. Require the intended path at the protected resource where possible |
| Access control list (ACL) | Service-owned grants such as legacy S3 object or bucket ACLs | Object Ownership with Bucket owner enforced disables ACLs. Check historical object ownership when migrating |

[How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [Amazon SQS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsqs.html) [Amazon SNS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsns.html) [AWS Lambda - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)

## 13.11 Derive a decision without losing the grant path

Start with a normal authenticated request by a user or role. Require a grant. Any applicable explicit deny defeats that grant. An implicit deny is the lack of a required allow. It matters **which authority** lacks that allow. An absent optional limit passes. A configured boundary with no matching allow fails a route that depends on it. Organization limits and service checks still apply even when a same-account shortcut below succeeds. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)

```mermaid
flowchart TD
  S[Same account ordinary resource] --> V{Explicit deny or applicable outer restriction}
  V -->|yes| D[Deny]
  V -->|no| P{Direct user or exact session grant}
  P -->|yes| A[Candidate allow]
  P -->|no| B{Boundary and session caps pass}
  B -->|no| D
  B -->|yes| G{Identity allow or grant to role ARN}
  G -->|yes| A
  G -->|no| D
  A --> K[Check service rules and other required actions]
```

This tree covers named grants. Inspect wildcard and account-principal forms separately. In each row assume no other path or veto unless the row supplies one.

| Trace | Evaluate in order | Outcome |
| --- | --- | --- |
| 1. Same-account IAM user | Resolve user and groups. Group permits GetObject. No boundary or bucket rule | Identity path allows |
| 2. Same-account role | Resolve a session to Reader. Bucket allows the role ARN. No identity allow. Boundary includes read and session policy is absent | Role grant allows. Omit read from the attached boundary and this path fails |
| 3. Direct assumed-role session | Bucket grants that exact session ARN. Identity policy, attached boundary and session policy each omit read | Direct session grant allows. An applicable explicit deny still blocks |
| 4. Cross-account assumption | A's caller must be allowed to assume B's role and B's trust must admit it. Evaluate conditions on the original caller | If both pass, issue B credentials. Start a new decision for B's data |
| 5. Cross-account object read | A's role remains in A. Require A-side effective authority and B-side resource consent | Either missing side denies. Both sides allow a standard bucket-owner-enforced read |
| 6. Direct resource grant | Same-account bucket names an IAM user ARN. Boundary omits read and identity policies are silent | Direct user grant allows. Switching to the account principal delegates to the account and requires caller authority |
| 7. Governed member | Identity grants. A parent organizational unit denies the action, or an allow layer is missing on an allow-list path | SCP blocks. Also evaluate applicable owner RCPs |
| 8. Bounded identity | Role permissions allow writing. Boundary allows only reading. No resource grant | Missing boundary allow denies writing. Boundary cannot create reading permission by itself |
| 9. Scoped session | Role permits T1 and T2. Issuance policy permits T1 only. No resource grant | T2 denied. T1 passes both checks |

[How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html)

```mermaid
flowchart LR
  Caller[Principal in A] --> A[Identity grant plus caller limits and SCP]
  Target[Object in B] --> B[Resource grant plus applicable RCP]
  A --> Both{Both account decisions allow}
  B --> Both
  Both -->|yes| Service[Endpoint and service requirements]
  Both -->|no| Denied[Stop]
```

A same-account grant to a specific STS federated-user session also survives implicit identity, boundary and session omissions. A grant to its underlying IAM user for a request by that federated session is subject to boundary and session limits. A wildcard Principal with an `aws:PrincipalArn` role condition has special behavior for implicit boundary and session omissions. Check explicit denies and each service's supported forms. A principal ARN condition also changes replacement behavior. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)

Role trust and KMS need separate profiles. Require explicit admission in trust. A same-account user named directly in trust can assume without another identity allow. Trust delegating to the account needs identity delegation. For a KMS key inspect key policy and grants. A same-account IAM allow relies on a key policy enabling the IAM path. For ordinary cross-account key-policy use require both key-side permission and caller IAM delegation and check that KMS supports the operation across accounts. A grant can give separate authority subject to its operations and constraints. [Grant a user permissions to switch roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_permissions-to-switch.html) [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html) [Access AWS Secrets Manager secrets from a different account](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html)

**Worked counterexample.** In B remove `s3:GetObject` from Reader's boundary, keep an identity allow and grant the role ARN a bucket read. Both paths now fail. In a paper simulation replace only the bucket principal with the exact current session ARN. That newly applicable path passes. Add an explicit deny on the same object to the boundary and the request fails again. To diagnose the real request capture the actual principal form and account pair before comparing statement text. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html)

### Where ordinary reasoning stops

- The resource wording `Principal: "*"` with an `aws:PrincipalArn` condition on a role can yield a different path from naming the role directly. The global key identifies a role even when STS issued a session. Record the matching statement form. Use a current explicit deny for mandatory prohibitions. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)
- A permissions boundary can cause a resource-policy Deny using NotPrincipal to deny even a listed exception. Model that legacy shape explicitly when importing policies. For new documents review an ARN-based exception with missing-key behavior tests. [NotPrincipal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notprincipal.html)
- For unsigned public S3 access, verify that this API admits an anonymous request and that the effective public access settings permit the proposed path. Require resource consent. Anonymous traffic has no group attachments or signed session attributes. A private requester’s access test cannot establish public reachability. [Blocking public access to your Amazon S3 storage](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html) [Bucket policies for Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-policies.html)

## 13.12 Turn a service API into permission checks

In the [Service Authorization Reference](RESEARCH.md), start with an operation, follow the resource types marked required, then inspect their ARN formats, supported conditions and dependent actions. An API can map to several IAM checks. Multiple APIs can map to one permission. For example, HeadObject normally checks GetObject. ListObjectsV2 checks ListBucket and uses a bucket ARN. Look up option-dependent checks before diagnosing a denied call. [AWS services - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/reference_policies_actions-resources-contextkeys.html) [Required permissions for Amazon S3 API operations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html)

| Service and action | Authorization target | A second question the provider must answer |
| --- | --- | --- |
| Amazon S3 `s3:GetObject` | Object `arn:aws:s3:::example-records/T1/R7` | Version selected? Check GetObjectVersion for explicit version reads and kms:Decrypt for an applicable customer key. ListBucket can affect whether a missing key yields a visible absence |
| EC2 `ec2:RunInstances` | AMI, instance, subnet, security group, network interface, volumes and other selected types | Which resources are created or used? Check tagging on creation and PassRole with an instance profile. `ec2:DescribeInstances` uses `*` |
| Lambda `lambda:InvokeFunction` | Function ARN, possibly qualified by alias or version | Does the resource grant match the qualifier? Later writes by the function use its execution role |
| DynamoDB `dynamodb:Query` | Table and applicable index. Include `table/Records/index/*` for the intended indexes | Can the caller select other partition keys? Use supported `dynamodb:LeadingKeys` constraints and restrict projections |
| KMS `kms:Decrypt` | Key ARN in IAM. In key policy `*` refers to the attached key | Do policy and grants admit this usage and encryption context? Check `kms:ViaService` for supported mediated paths |
| SQS `sqs:SendMessage` | Queue ARN derived from resolved queue ownership | If SNS delivers, does the queue trust the service from this topic? Check encryption dependencies |
| SNS `sns:Publish` | Topic ARN for a topic publish | Is the caller publishing to a topic or another destination type? Delivery to each subscriber is another effect |
| Secrets Manager `secretsmanager:GetSecretValue` | Full secret ARN including generated suffix | Does a customer-managed key permit decryption? Cross-account use needs an appropriate customer key |
| ECR `ecr:BatchGetImage` | Repository ARN | Pull also needs the relevant layer actions. `ecr:GetAuthorizationToken` uses `*` and authenticates a registry client |

[Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html) [Amazon EC2 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonec2.html) [AWS Lambda - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html) [Amazon DynamoDB - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazondynamodb.html) [AWS Key Management Service - Service Authorization…](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awskeymanagementservice.html) [Amazon SQS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsqs.html) [Amazon SNS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsns.html) [AWS Secrets Manager - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssecretsmanager.html) [Amazon Elastic Container Registry - Service…](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonelasticcontainerregistry.html) [S3 and AWS KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html) [Access AWS Secrets Manager secrets from a different account](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html)

**Proposal.** Require a versioned provider manifest per operation. Record authorization action, supported resource kinds, required bindings, condition key types, dependency predicates, owner resolver, list filter, service-specific checks and effect. Reject a new handler with no manifest. In a deployment diff, expand wildcards against both catalogues to surface newly included actions. A static grant list ages as providers ship features. [AWS services - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/reference_policies_actions-resources-contextkeys.html)

For `records:Export` expand into Read on R7 version 12 and Deliver on destination D3. A failure on Deliver prevents release even if Read passes. For encrypted data add a key operation under the actual decryption actor. At commit check object generation and destination again. A worker reading ahead must never expose its internal buffer through a status endpoint.

## 13.13 Parse names without changing the object

An ARN uses `arn:partition:service:region:account-id:resource`. Split at the first five colons. The last field belongs to the service. An IAM role is global within its partition, with an empty Region. A regional function may end `function:Export:live`. An S3 bucket omits both Region and account. Resolve its owner independently. The partitions `aws`, `aws-cn` and `aws-us-gov` separate namespaces. IAM delegation remains inside a partition. [Identify AWS resources with Amazon Resource Names (ARNs)](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference-arns.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)

**Parser specification for the clone.**

1. At a provider boundary require a complete concrete identifier. Check the literal prefix, allowed partition and registered service. Reject pattern characters where they are reserved. Keep a separate representation for a policy pattern. A literal star in a service object key needs a distinct treatment from a wildcard in policy.
2. Validate the type using service metadata. Check region or required empty slot, twelve-digit account where applicable, resource delimiter, length and path rules. Preserve the original resource bytes and case. Compare paths on the same decoded identifier the storage API will use. Never globally collapse `//` or remove `..` from an object key.
3. For a policy, support service-appropriate wildcards in eligible segments. IAM permits `*` matching zero or more characters and `?` one. Slashes within a resource can match a star. A trailing star in an ARN segment can extend beyond colon boundaries. Service namespaces in ARNs cannot use wildcards. Review every broad suffix. An incomplete ARN in an identity policy such as `arn:aws:sqs` can expand to `arn:aws:sqs:*:*:*`. Session policies require complete ARNs. [Identify AWS resources with Amazon Resource Names (ARNs)](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference-arns.html) [Resource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html)
4. Resolve the concrete name to a stable ID and generation. Compare its immutable tenant with the routed provider. A delete followed by recreation changes the generation. Recheck generation when applying a cached grant. Preserve the intended behavior of future-name wildcard policies separately from bindings to one ID.

Test `arn:aws:iam::111111111111:role/ops/Reader` against a parser that strips paths. If a different role resolves, reject the parser. Test a function qualifier containing a colon and S3 keys `T1/a/b` and `T1/a//b`. Both keys can match `T1/*` while naming two objects. The runnable provider uses one fixed resource grammar.

## 13.14 Give tags an issuer

A retailer hosts 500 customer projects. Its directory assigns each support engineer a tenant. Its deployment pipeline assigns every secret a tenant and records a second approver for changes. One Reader policy can scale with the number of projects because the resource selector is fixed and the tenant equality varies per request. Keep production membership and emergency export approval separate.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect":"Allow",
    "Action":"secretsmanager:GetSecretValue",
    "Resource":"arn:aws:secretsmanager:us-west-2:222222222222:secret:records/*",
    "Condition":{
      "StringEquals":{"aws:ResourceTag/Tenant":"${aws:PrincipalTag/Tenant}"},
      "Null":{"aws:PrincipalTag/Tenant":"false","aws:ResourceTag/Tenant":"false"}
    }
  }]
}
```

Evaluate Tenant T1 against T1, then change only the secret to T2. The grant disappears. Independently test the key permission. If a worker can relabel itself or the target, it can change the comparison. Reserve tag administration, removal and session overrides for governed writers. Validate exact case and vocabulary on ingestion. AWS context key names can compare without case while services can store distinct tag spellings. [IAM tutorial: Define permissions to access AWS resources…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_attribute-based-access-control.html) [IAM tutorial: Define permissions to access AWS resources…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_attribute-based-access-control.html) [AWS Secrets Manager - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssecretsmanager.html) [Condition](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition.html)

At create time the resource may have no labels yet. On actions that support them, require `aws:RequestTag/Tenant` equal to a trusted principal value, `Null` false for the required tag and `ForAllValues:StringEquals` on `aws:TagKeys` to limit the entire key set. Check the additional tagging permission. On update check the existing resource and the proposed result. Guard remove-tag APIs independently. In a cross-account role require a trusted source for session attributes and constrain `sts:TagSession` in the assumption path. Mark Tenant transitive only when later targets trust the same issuer and vocabulary. A supplier's `T1` may name another company. Map issuer and tenant together at ingress. [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [IAM tutorial: Define permissions to access AWS resources…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_attribute-based-access-control.html) [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)

### Protect a label from its own consumer

Replay the tenant example in the records provider. Move only the object's classification from T1 to T2 and advance its generation. The previous decision must expire at the release gate even when the session and action remain identical. A support operator can request reclassification, an independent owner approves it and a deployment identity writes the tag. Record old value, new value, label issuer and change ticket. Keep a separate explicit deny for records on hold. Preserving approval history matters when an operator later investigates a successful read under an earlier label.

## 13.15 Govern both sides of an account boundary

AWS Organizations has a management account, an organization root, organizational units (OUs) and member accounts. Each account sits at one location in the hierarchy. Consolidated billing groups charges. Use a delegated administrator for supported shared services so day-to-day security operations can run in a member account. Delegation is service-specific. Keep account creation and recovery under separate control. [Terminology and concepts for AWS Organizations](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html)

```mermaid
flowchart TD
  M[Management account] -->|manage hierarchy| Root[Organization root]
  Root --> Work[Workloads OU]
  Root --> Sec[Security OU]
  Work --> Dev[Development]
  Work --> Stage[Staging]
  Work --> Prod[Production]
  Sec --> Ops[Delegated security administration]
  Sec --> Log[Log archive]
  Work -->|caller SCP path| Check[Read request]
  Prod -->|supported resource RCP path| Check
  Check --> Grant[Check caller and resource grants]
```

For a covered member principal, find an applicable SCP allow at every level from root through the account. Union allows at one level and intersect across levels. A deny at any level wins. Removing a full-access attachment changes that level to an allow-list if narrower allows remain. Adding full access below a restrictive parent cannot recover a missing parent allow. The management account is outside this principal restriction. Member root users normally remain covered. Service-linked roles have an exemption. [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html)

For covered resources, traverse the owner's path for RCPs. A mandatory `RCPFullAWSAccess` remains when enabled. Target specific denies such as denying an unapproved external principal access to supported production data. Account for service principals, service-linked roles and service-specific exceptions before rollout. An external caller can be outside your SCP reach and still encounter your RCP. An SCP restricting your callers follows them to external targets. [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) [RCP syntax](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps_syntax.html)

Onboard an account in a quarantine OU. Establish audited recovery, trail delivery, baseline guardrails and workforce assignments. Probe with permitted and denied requests before moving it. Recompute *both* paths on an OU move. For retirement first block new sessions and workloads, retain accessible evidence and resolve external shares, backups and service dependencies. Closing a member account has a recovery period and billing implications. Track closure state separately from removing a directory assignment. [Terminology and concepts for AWS Organizations](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html) [Closing a member account in an organization with AWS…](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_accounts_close.html) [Security](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html)

## 13.16 Translate a workforce assignment into credentials

IAM Identity Center supplies workforce single sign-on (SSO). Choose an identity source such as the built-in directory or an external provider. A System for Cross-domain Identity Management (SCIM) connector can provision and update directory users and groups. SAML handles the external sign-in. Provisioning can lag even when login works. Diagnose missing application tiles by checking the synchronized user, group, assignment and provisioning result independently. [Configure SAML and SCIM with Microsoft Entra ID and IAM…](https://docs.aws.amazon.com/singlesignon/latest/userguide/idp-microsoft-entra.html) [What is IAM Identity Center?](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html) [Create, manage, and delete permission sets](https://docs.aws.amazon.com/singlesignon/latest/userguide/permissionsets.html)

```mermaid
sequenceDiagram
  participant HR as Enterprise directory
  participant IC as IAM Identity Center
  participant A as Target account
  participant D as Ada
  HR->>IC: Provision user and group by SCIM
  IC->>A: Provision permission set role on assignment
  D->>HR: Authenticate with MFA
  HR->>IC: SAML response
  D->>IC: Select account and permission set
  IC-->>D: Account role access for console or CLI
  D->>A: Signed operation under provisioned role
```

Assign a group, permission set and account together. The permission set is a reusable configuration for the role IAM Identity Center provisions in each assigned account. Include the intended policies, session duration and boundary where applicable. Ensure referenced customer policies exist at the expected name and path in each destination. Provision changes and inspect failed assignments. A directory group is distinct from an IAM group local to one account. An application assignment gives access to a configured application under its federation and application permissions. [PermissionSet](https://docs.aws.amazon.com/singlesignon/latest/userguide/permissionsetsconcept.html) [Assign user or group access to AWS accounts](https://docs.aws.amazon.com/singlesignon/latest/userguide/assignusers.html) [Assign user access to applications in the IAM Identity…](https://docs.aws.amazon.com/singlesignon/latest/userguide/assignuserstoapp.html)

Use `aws configure sso` followed by `aws sso login --profile dev` and `aws sts get-caller-identity --profile dev` with the configured profile name. The CLI uses its SSO session to obtain temporary AWS account credentials. Track browser, Identity Center and issued AWS role session lifetimes separately. Disable new login, remove direct and group assignments and follow the active-session procedure during urgent withdrawal. [Configuring IAM Identity Center authentication with the…](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html)

## 13.17 Separate development, staging, production and security

Run builds in development. Promote a reviewed artifact digest to staging under a deployment role trusted by the pipeline issuer for a dedicated subject. In production give a different deployment role access only to the approved artifact and target. Give the development application role no production deployment trust. Give staff a short-lived diagnostic route on approval. Record the release ID, actor, role and time at each transition. The security account reviews findings. A separate logging account accepts trail delivery and restricts deletion. [Security](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html) [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html)

| Transition | Authority to establish | Verification and recovery |
| --- | --- | --- |
| Dev developer to production diagnostics | Separate requester role in dev, explicit caller grant and production trust tied to independently approved eligibility | Ordinary builds fail issuance. Pre-create a reviewed recovery path and test it during IdP failure |
| Staging to production | Production deployment automation verifies the digest, approval and scoped PassRole | A staging worker can submit evidence only. Roll back a bad release with a new reviewed invocation |
| Security to each account | Deploy versioned audit trust via the account baseline, with exact reviewer role and appropriate organization condition | Inventory missing roles and unresolved principal IDs. Repair from pinned trust after replacement |
| Partner to customer | One partner role and customer-specific external ID per approved agreement, separate report prefix and end date | A mismatched tenant fails issuance. Remove trust, block residual sessions and review read logs when contract ends |

A central auditor can enumerate evidence across accounts without holding a production deployment role. Review both the administrator who edits the trust and the administrator who assigns the external role. Delegated administration in Organizations and an STS delegation have distinct approval and removal paths. [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html) [Terminology and concepts for AWS Organizations](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)

## 13.18 Operate the identity from enrollment to deletion

Use the [governance lifecycle](../09-governance/README.md). Store desired state and observed state separately. A connector can acknowledge an update before every authorization surface has changed. [Troubleshoot IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html)

1. **Join.** Bind a stable directory subject to an owner, team, account and review date. Assign a group and permission set. For a legacy IAM user, create the user without credentials, assign the group and any boundary, enroll MFA for interactive use and approve each credential separately. For workloads create the role with narrow trust before attaching its runtime policy. [Create an IAM user in your AWS account](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_users_create.html) [IAM user groups](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_groups.html) [CreateRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateRole.html)
2. **Issue and rotate.** Prefer temporary access. Where an exception requires a long-lived key, inventory its owner and consumers, deliver the replacement once via a secret manager, verify consumer cutover by key ID, disable the old key and observe before deletion. A lost creation response requires replacement or reconciliation. [Manage access keys for IAM users](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html) [CreateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateAccessKey.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)
3. **Move.** Remove the old assignment and inherited groups, check for direct resource grants and revoke obsolete sessions before adding conflicting duties. For a managed update test a candidate revision, switch the default and probe all attachments. Rolling back to a prior version can restore a withdrawn grant. [Managed policies and inline policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_managed-vs-inline.html) [CreatePolicyVersion](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicyVersion.html)
4. **Review.** Reconcile key and MFA reports, last accessed activity, owner roster and unused findings. Route unused roles to the owner. Include disaster recovery jobs that run infrequently. An abandoned integration needs an explicit retirement decision. [Generate credential reports for your AWS account](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_getting-report.html) [Refine permissions in AWS using last accessed information](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_access-advisor.html) [Understand how IAM Access Analyzer findings work](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-concepts.html)
5. **Leave.** Disable the upstream identity and login, remove assignments and group sources, stop new issuance, disable access keys and close active paths. Inventory chained sessions and grants on resources. Delete credentials, MFA associations, policy attachments and memberships before deleting an IAM user. Deactivating a person, suspending a workload and closing a whole account require different runbooks. [Remove or deactivate an IAM user](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_users_remove.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [Disabling permissions for temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html)

**Trace the residual window.** A role session issued at 09:58 expires at 10:58. Removing trust at 10:00 can stop renewals after propagation. At 10:03 an existing client could still read. For an ordinary customer role the revoke operation installs a deny using `aws:TokenIssueTime` and a cutoff, affecting multiple sessions. Check for new issuance during propagation and confirm later sessions behave as intended. Disabling the original user key cannot erase a role session in another account. Handle each downstream role separately. For Identity Center roles follow its dedicated revocation procedure. Keep records of the last successful protected effect and first sustained denial, including jobs in flight. [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

## 13.19 Let the platform deliver workload credentials

```mermaid
sequenceDiagram
  participant O as Deployment operator
  participant H as Platform identity agent
  participant S as Role issuer
  participant W as SDK in workload
  participant R as Resource provider
  O->>H: Bind workload to approved role
  H->>S: Present workload or service evidence
  S-->>H: Short lived session
  W->>H: Request credentials on local protected path
  H-->>W: Key ID, secret, token and expiry
  W->>R: Signed read
  R->>R: Enforce session permissions
  W->>H: Refresh before expiration
```

This is a delivery model. In IRSA the SDK can exchange evidence directly. For EC2 an instance profile connects the role to the instance. Instance Metadata Service version 2 (IMDSv2) requires a token obtained by PUT for subsequent metadata requests. The metadata token and STS session token serve different endpoints. Require IMDSv2, restrict access by workload and test hop limits with the actual container network. A process able to use the instance's credential path can act with that role. [IAM roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html) [Use the Instance Metadata Service to access instance…](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html)

| Runtime | Who supplies the credentials? | Isolation and negative test |
| --- | --- | --- |
| ECS | The agent exposes task credentials to the container provider. The task execution role serves the platform's launch work | Put data rights on the task role. Check that the application cannot use the host instance role |
| EKS IAM roles for service accounts (IRSA) | A projected Kubernetes service account token and cluster OIDC provider support web identity exchange | Match exact namespace, service account and audience. A second service account must fail |
| EKS Pod Identity | A cluster association and Pod Identity Agent support the container credential provider. The service assumes a role trusted to `pods.eks.amazonaws.com` | Check agent health, supported SDK and node credential isolation. Test an unassigned service account |
| Lambda | Lambda assumes the execution role for the function and provides temporary credentials | Grant minimal log and data access. Test a second table and review who can update code |
| Service-linked role | AWS service controls linked trust and lifecycle | Inspect the owning service and dependent resources before removal |

[Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html) [IAM roles for service accounts](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html) [Learn how EKS Pod Identity grants pods access to AWS…](https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html) [Defining Lambda Event Function permissions with an…](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html) [Create a service-linked role](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create-service-linked-role.html)

Server-side request forgery (SSRF) lets an untrusted URL influence a server's outbound request. Restrict destinations after resolution, handle redirects, isolate metadata from general fetch processes and keep credential delivery out of reverse proxies and logs. IMDSv2 adds a handshake. A process that already controls the workload needs isolation and a narrowly scoped role. A [Linux service sandbox](../11-linux-iam/README.md) and a [dedicated administration compartment](../12-qubes-os/README.md) protect different stages. Test isolation with a synthetic credential broker and record only an allow or refusal. [Use the Instance Metadata Service to access instance…](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html) [Security](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html)

## 13.20 Review authority to change authority

Start with the protected effect and work backwards. Who can change the policy, impersonate the actor, replace the code that runs under the role or supply a decisive tag? Model an edge only after checking all conditions and service dependencies. These defensive exercises use design review and owned fixtures. [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html) [Security](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html) [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [Validate policies with IAM Access Analyzer](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html)

| Scenario and observable symptom | Control at the deciding boundary | Contain and verify |
| --- | --- | --- |
| A deployment combines a broad role-passing permission with control of application code. The runtime reads beyond its release scope | Approve the execution role independently, constrain service and role, separate publishing from invocation and review changes to code and configuration | Pause the deployment, inspect the parent event and actual runtime role, replace affected sessions and rerun a forbidden read |
| A policy maintainer can change a shared default, remove a boundary or rewrite trust. Many callers acquire unexpected capabilities | Separate attachment, version and boundary ownership. Require independent review and deny changes to protected controls outside a recovery path | Pin the last reviewed version, compare all affected attachments and test existing sessions |
| Wildcard resource or action expands to a newly added operation, or a bucket becomes public | Diff grants against the service catalogue, enforce S3 Block Public Access and analyze external access before publishing | Restore intended policy and ownership settings. Confirm anonymous denial and legitimate delivery |
| A tenant can choose another customer's integration or an unreviewed tag crosses a chain | Bind external ID and source conditions, restrict tagging authority and record transitive keys | Block issuance, trace child sessions across accounts and verify customer-specific denials |
| A build log contains key material or a URL, or a stolen workload session appears on an unusual path | Use workload providers, short sessions, redaction and path conditions compatible with service calls | Disable exposed long-lived keys, stop renewal, deny affected sessions and inspect data events through expiry |
| A browser session survives employee departure or a hijacked portal issues new credentials | Protect browser sessions, use phishing-resistant factors and independently inventory active AWS sessions | Close IdP and portal sessions, block current resource access, verify renewal and data paths separately |
| An account moves out of a restricted OU, or a broad organization deny breaks recovery | Check old and new inherited policies, canary each change and protect the management account | Reattach a reviewed policy or restore the prior placement. Verify recovery and a prohibited member operation |

[Blocking public access to your Amazon S3 storage](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html) [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html) [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html)

## 13.21 Reconstruct a decision from evidence

A CloudTrail event gives a service's account of a call. Start with event source, event name, Region, account, request ID, actor and error. Correlate an issuance event with later use via session issuer, access key ID where recorded, principal ID, source identity and times. Repeated session names can collide. PassRole is checked as part of the parent operation. Protect log access because request metadata can identify employees and customers. [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html) [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html)

Management events cover changes such as CreateRole. The regional event history covers the last 90 days of management events. Configure relevant data events for object reads and writes and retain a trail for longer investigations. Confirm selectors, Region, delivery, cost and cross-account visibility with known events. An IAM management event can appear in a different Region from an object read. [Working with CloudTrail event history](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/view-cloudtrail-events.html) [Understanding CloudTrail events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-events.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html) [AWS STS Regions and endpoints](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_region-endpoints.html)

| Investigation | Evidence to collect | Limit and next step |
| --- | --- | --- |
| Who has old credentials? | Generate and retrieve the account credential report. Compare active keys and MFA state with the exception inventory | Inspect workloads, sessions and external directories separately |
| What can we remove? | Access Advisor service and action last accessed data, unused access findings and actual effect receipts | An attempt can count. Record the observation period and scheduled jobs before removing permissions |
| Who outside can reach R7? | IAM Access Analyzer external finding, supported resource and zone of trust | Organization scope treats other members as internal. Inspect internal access where supported. A finding describes a possible grant |
| Is a change well formed? | ValidatePolicy errors and warnings, custom checks for new access and policy simulator cases | Simulation has limits for resource policies, organizational conditions and cross-account calls. Verify with an isolated live pair |
| Did data leave? | Object data event plus service delivery receipt, byte count and approved destination | A control-plane edit or authorization result alone cannot establish delivery |

[Generate credential reports for your AWS account](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_getting-report.html) [Refine permissions in AWS using last accessed information](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_access-advisor.html) [Understand how IAM Access Analyzer findings work](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-concepts.html) [Getting started with AWS Identity and Access Management…](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-getting-started.html) [Validate policies with IAM Access Analyzer](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html) [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html)

For a quarterly review preserve the inventory revision, test scope, exceptions, reviewer, remediation owner and retest evidence. A clone can join versioned policy facts to decision logs and independently recorded effects. Use an analyzer to search for a principal outside the approved set satisfying a policy, return the witness and state unsupported predicates. Generate unused-access proposals from successfully observed use and an explicit coverage interval. Confirm with the owner before withdrawal. The [implementation](IMPLEMENTATION.md) describes how to keep the audit reader independent of the policy writer.

Continue to [sections 13.22–13.28](IMPLEMENTATION.md) for the schema, API contracts, distribution protocol and experiments. Use a disposable sandbox for live comparisons. The remaining cases can also be traced on paper.

## 13.29 Ten end-to-end decisions

Follow each diagram from proof to effect and then withdrawal. These are predictions for explicit fixtures. Assume TLS, commercial AWS, a regional signing endpoint, synchronized time and active credentials unless a step changes one fact. Service calls use Signature Version 4 with the current credential set. Configure object and table data events before tracing data operations. Use an account trail or centralized organization evidence for management events. Separate service error, IAM verdict and actual downstream result. [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html) [Understanding CloudTrail events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-events.html) [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html)

### 1. Ada reads the approved S3 object

Ada uses her employer's MFA-protected workforce login in a [separate administration compartment](../12-qubes-os/README.md). Her T1 assignment provisions an export-review role in the bucket account. The directory sets Tenant. No user-controlled tag may override it. Assume bucket-owner-enforced ownership, SSE-S3 and no endpoint restriction. [Create, manage, and delete permission sets](https://docs.aws.amazon.com/singlesignon/latest/userguide/permissionsets.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html) [Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html)

```mermaid
sequenceDiagram
  participant A as Ada
  participant I as Workforce portal
  participant C as CLI
  participant S as S3
  participant T as Trail
  A->>I: Federated login with MFA
  I-->>C: Account role credentials
  C->>S: Signed GET for T1/R7
  S->>S: Resolve owner, tenant, session and limits
  S-->>C: Release fixture on allow
  S-->>T: Configured object data event
  I->>I: Withdraw assignment and stop renewal
```

The SDK signs the exact key and sends the token. S3 evaluates GetObject against the object ARN, role permission, trusted Tenant and transport facts, bucket policy and applicable limits. No boundary, session scope or guard vetoes the approved read. Repeat with T2 under the same temporary session. Expect denial absent another path. Join the configured GetObject event to the issuer and approval receipt. For a direct read the application has lost the ability to demand a second live approval. Where that approval matters, keep the object private to the worker and gate delivery. On reassignment remove the account assignment, constrain existing sessions and track downloaded copies separately. [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html)

### 2. EC2 resolves a database secret

A billing process on a dedicated instance needs the password for one synthetic database. The provisioner binds an approved profile. EC2 is trusted to assume the role. The process runs under a local account and uses the provider's IMDSv2 exchange. [Use the Instance Metadata Service to access instance…](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html) [IAM roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html) [AWS Secrets Manager - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssecretsmanager.html)

```mermaid
sequenceDiagram
  participant H as Instance SDK
  participant M as IMDSv2
  participant S as Secrets Manager
  participant K as KMS
  participant T as Evidence
  H->>M: Obtain metadata token and role credentials
  M-->>H: Expiring session
  H->>S: Signed GetSecretValue
  S->>S: Check caller and secret ARN
  S->>K: Decrypt under applicable requester authority
  K-->>S: Authorized decryption
  S-->>H: Release selected version
  S-->>T: GetSecretValue event
  H->>M: Refresh as expiry approaches
```

Check `secretsmanager:GetSecretValue` on the full secret ARN. For this customer key require `kms:Decrypt` through the permitted service and encryption context. Inspect key policy or grant, role scope, network endpoint and governance. A valid role with the wrong key conditions reaches the secret service and fails at decryption. Correlate GetSecretValue with KMS evidence, never log plaintext. Removing the profile cuts future delivery after propagation. Stop current use through policy, contain the process and rotate the database password because the retrieved value has its own lifetime. [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html) [Access AWS Secrets Manager secrets from a different account](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html) [Disabling permissions for temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html)

### 3. A function commits an idempotent table update

A scheduled Lambda updates one export manifest in DynamoDB. The deployer needs permission to configure the function and pass the execution role. The invocation path needs the correct event service principal and supported source constraints. Separately, the role trusts Lambda. [Defining Lambda Event Function permissions with an…](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html) [AWS Lambda - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html) [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)

```mermaid
sequenceDiagram
  participant E as Event source
  participant L as Lambda
  participant H as Handler SDK
  participant D as DynamoDB
  participant T as Evidence
  E->>L: Invoke under function policy
  L->>H: Execution role credentials
  H->>D: Signed UpdateItem with expected record version
  D->>D: Check table scope, partition key and condition
  D-->>H: Commit or conditional failure
  D-->>T: Selected data event
  L->>L: Refresh runtime credentials as required
```

Runtime authority comes from the execution session. Constrain `dynamodb:UpdateItem` to Records and authorized leading keys. Govern the table policy, SCP and session restrictions. At the table require a matching version and a unique export ID. An IAM allow can coexist with ConditionalCheckFailedException on a duplicate delivery. Verify one committed version and correlate function request ID with the table receipt. Removing the trigger blocks that path to new invocations. Drain queued retries, restrict current execution authority and allow outstanding sessions to expire. [Amazon DynamoDB - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazondynamodb.html) [Logging data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html) [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html)

### 4. A Kubernetes job exchanges an assertion

An EKS service account `processing/reader` is bound to one IAM role through IRSA. Configure the cluster issuer in IAM. Pin `sub` to `system:serviceaccount:processing:reader` and `aud` to `sts.amazonaws.com`. Treat authority to run as this service account as a grant. [IAM roles for service accounts](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html) [Assign IAM roles to Kubernetes service accounts](https://docs.aws.amazon.com/eks/latest/userguide/associate-service-account-role.html)

```mermaid
sequenceDiagram
  participant K as Kubernetes
  participant P as Pod SDK
  participant S as STS
  participant Q as Queue
  participant T as Trail
  K->>P: Project bounded service account token
  P->>S: AssumeRoleWithWebIdentity
  S->>S: Verify issuer, audience, subject and trust
  S-->>P: Role credentials
  P->>Q: Signed ReceiveMessage
  Q->>Q: Evaluate role, queue and outer limits
  Q-->>P: Approved message
  S-->>T: Exchange event
  K->>P: Rotate projected evidence
```

STS consumes the IdP token as proof in the exchange. The resulting role signs the queue request. Restrict the queue ARN, owner-side consent and any decryption dependency. Processing also needs separate permissions for visibility changes or deletion. Compare the issuance event's provider and subject with the deployment and selected SQS events. If a second namespace obtains the role, review subject binding. Remove the workload assignment, close assumption, restrict live credentials and wait for both projected evidence and session expiry. Deleting a pod alone cannot recall exported credentials. [Amazon SQS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsqs.html) [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html)

### 5. A developer crosses into production for diagnosis

Ada's dev workforce role obtains a time-bound production approval. The dev administrator delegates only the named diagnostic role. Production trusts that role with a constrained source identity and suitable proof of approval. Enforce approval in the broker or a controlled assignment. A self-chosen session label cannot supply it. [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html) [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html)

```mermaid
sequenceDiagram
  participant A as Ada in dev
  participant G as Approval broker
  participant S as STS
  participant P as Production EC2
  participant L as Security archive
  A->>G: Approved ticket and signed dev identity
  G->>S: Authorized role exchange under bound dev session
  S->>S: Check caller grant and production trust
  S-->>G: Scoped diagnostic session
  G->>P: Signed DescribeInstances in approved Region
  P-->>G: Instance metadata under approved grant
  G-->>A: Filtered diagnostic result
  S-->>L: Assumption evidence
  P-->>L: Describe event
```

The broker must control the authorized dev session and release path. Bind the whole path to the operator and ticket. A role-to-role exchange has a one-hour cap. Choose 15 minutes. Production's SCP and the role's session limits constrain DescribeInstances on `*`. If users must see only a subset of hosts, keep the credential with the broker and filter results there. Confirm the production session issuer and original source in the archive. Withdraw trust for future sessions and apply a live cutoff to stop existing reads. The dev session can still have its own lifetime. [Amazon EC2 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonec2.html) [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html) [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html)

### 6. A vendor collects one customer's report

A partner workload authenticates under its own task role. The partner registry maps the authenticated customer to the destination role and external ID in section 13.7. Require a unique pairing. [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html) [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)

```mermaid
sequenceDiagram
  participant V as Vendor task
  participant R as Customer registry
  participant S as Customer trust through STS
  participant B as Report bucket
  participant A as Audit
  V->>R: Resolve approved customer
  R-->>V: Role and external ID
  V->>S: Signed AssumeRole
  S->>S: Match vendor role and external ID
  S-->>V: Customer report session
  V->>B: Signed GET for approved prefix
  B-->>V: Return customer report
  S-->>A: Issuance event
  B-->>A: Selected data event
```

Check vendor-side AssumeRole scope and customer trust at issuance. The resulting customer role and optional session policy restrict GetObject to one customer's report. Verify provider tenancy at job completion. Use the lab's role exchange with a non-sensitive synthetic agreement ID and a second mismatched fixture. The mismatch must fail at issuance. Correlate the partner job with both events. For termination stop partner scheduling, remove trust, deny live sessions and account for already delivered reports. An external ID change alone cannot terminate existing sessions. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html)

### 7. An ancestor denies a restricted service

A member role can publish to a local SNS topic. The security team denies `sns:Publish` in the workloads OU during a containment exercise. Assume a normal member role and a direct topic publish. [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html) [Amazon SNS - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonsns.html)

```mermaid
sequenceDiagram
  participant W as Member workload
  participant S as SNS
  participant O as Effective organization rules
  participant T as Evidence
  W->>S: Signed Publish with task credentials
  S->>O: Check caller path and target restrictions
  O-->>S: Workloads OU explicit deny
  S-->>W: Refuse publish
  S-->>T: Denial where logging covers operation
  W->>W: Refresh under same member role
  W->>S: Retry under same restriction
  S-->>W: Refuse again
```

Trace the task role session, local grant, topic owner, inherited paths and applicable resource restrictions. Even a broad local grant cannot undo the ancestor deny. Verify no delivery receipt, then compare with a control topic operation allowed by the test plan. Preserve the policy attachment management event and configure needed publish data events. New credentials after expiry encounter the same rule. Roll back the scoped attachment with the organization operator and verify both the permitted baseline and the other guardrails. [Logging data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html) [AttachPolicy](https://docs.aws.amazon.com/organizations/latest/APIReference/API_AttachPolicy.html)

### 8. A boundary stops a proposed authority change

A deployment job requests a function configuration change to use an execution role outside its approved set. The signed caller has broad deployment rights but its boundary includes PassRole only for `release/Runtime`. Use a paper trace and simulator fixture with a synthetic alternative. [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)

```mermaid
sequenceDiagram
  participant J as Build job
  participant S as STS
  participant L as Lambda control
  participant I as Permission checks
  participant T as Trail
  J->>S: Approved role exchange
  S-->>J: Bounded deployment session
  J->>L: Signed UpdateFunctionConfiguration
  L->>I: Check configuration and proposed role
  I-->>L: Required PassRole omitted by boundary
  L-->>J: Deny before changing execution identity
  L-->>T: Parent operation error
```

Treat the selected execution role as another target. Even if the caller may edit the function and the role trusts Lambda, the identity path lacks effective permission to pass this role. Confirm the function still has its approved role. Inspect the configuration event's role parameter. Review whether the job can edit its own boundary or replace the approved role policy. Allow the build session to expire and separately review earlier deployments because shortening a build session cannot undo a committed configuration. [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [AWS Lambda - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html) [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html)

### 9. Share an object directly with an external role

Account A's research role stays in A. Account B's bucket allows that exact role to read a synthetic object. Use SSE-S3 and bucket-owner-enforced ownership. Assume the caller boundary and session allow the read. [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [CLI put-bucket-policy](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-bucket-policy.html)

```mermaid
sequenceDiagram
  participant R as Research role in A
  participant S as S3
  participant A as Caller authority
  participant B as Bucket owner
  participant T as Both evidence owners
  R->>S: Signed GET under A credentials
  S->>A: Check caller permissions and ceilings
  S->>B: Check bucket consent and resource limits
  A-->>S: Allow
  B-->>S: Allow
  S-->>R: Object
  S-->>T: Data event where configured
```

Identify the original role session in the request. Neither a B role nor a B session is issued. Remove A's allow and repeat after propagation. Restore A and remove B's allow. Both variants should deny. To compare live, adapt step 12 using A's exact isolated runtime role, with an approved separate source object grant and no other paths. Expiry ends the particular A credential. Remove B's policy grant to end consent across refreshes. If migrating to a customer-managed KMS key, add a separate cross-account key analysis. [Required permissions for Amazon S3 API operations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html) [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html)

### 10. End employment while an export waits

At 09:58 Ada signed a request to queue R7. At 10:00 her employment ends. The queue stores Ada's immutable originating subject, record generation and approval ID. The worker uses a separate runtime role. A stop rule scoped solely to Ada's AWS principal leaves the worker's authority to fetch intact. [Workforce withdrawal](../09-governance/README.md) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html)

```mermaid
sequenceDiagram
  participant A as Ada
  participant I as IdP and Identity Center
  participant P as Export API
  participant H as Lifecycle authority
  participant W as Worker
  participant T as Evidence
  A->>I: Sign in and select account
  I-->>A: Temporary role credentials
  A->>P: Signed request for R7
  P->>W: Enqueue intent under Ada ID
  H->>I: Disable login, assignments and active paths
  H->>P: Advance subject cutoff
  W->>P: Signed delivery attempt with worker credentials
  P->>H: Check Ada and approval again
  H-->>P: Withdrawn
  P-->>W: Cancel before release
  P-->>T: Link admission, withdrawal and cancellation
```

The proposed application verifies the worker, then rechecks Ada's grant and approval at delivery. Expect zero bytes released after the cutoff, a protected cancellation receipt and a blocked new login. Examine Identity Center and CloudTrail evidence for residual role activity until the last relevant session ends. Inspect presigned capabilities, chained roles and external copies separately. If the worker released data first, escalate the completed disclosure for reconciliation. An account policy cannot retract delivered material. [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [Module 8](../08-revocation/README.md)

### Check your model

Revisit R7 with three changes. Delete and recreate Reader with the same role name, replace an exact session grant with a role grant and pause policy publication during delivery. A durable trust reference can become unresolved, an implicit boundary omission can now constrain the grant, and the proposed provider must refuse after its lease expires. Explain each observation from the principal ID, grant path and effect deadline. Then run [the local tests](IMPLEMENTATION.md) and compare them with the [review matrix](RESEARCH.md).
