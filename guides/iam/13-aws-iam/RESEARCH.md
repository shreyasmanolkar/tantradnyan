---
title: "Module 13. Evidence, conformance cases and implementation review"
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

# Module 13. Evidence, conformance cases and implementation review

Use this notebook to review [the decision model](README.md) and reproduce [the implementation checks](IMPLEMENTATION.md). It assumes familiarity with the earlier IAM workbooks. What would distinguish an issuance failure from a failed resource grant? Which observations can establish the correct authorization path? How far can a local result generalize to AWS?

## 13.30 Evidence and scope

Reviewed against the continuously updated AWS documentation on 2026-12-25. Dates here describe the review snapshot. AWS updates many pages in place. Recheck the operation, partition, endpoint, service profile and feature support at deployment. The IAM and STS Query APIs use API version `2010-05-08` and `2011-06-15` respectively. A document's `2012-10-17` selects policy grammar. Keep that separate from a managed policy identifier such as v3, a resource generation and the compiler revision. Compare the sample requests in [CreateRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateRole.html), [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) and [Version](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_version.html).

| Question | AWS documents | Observable comparison and evidence to retain | Engineering inference | Local proposal |
| --- | --- | --- | --- | --- |
| Where is policy evaluated? | IAM replicates control information to regional data planes. [Resilience in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/disaster-recovery-resiliency.html) | Change one isolated attachment. Timestamp probes to multiple independently regionalized providers | Decision reads can outnumber edits by orders of magnitude. Endpoint skew alone cannot locate a cache | Publish immutable revisions and use regional evaluators |
| Who signed? | Scope and canonicalization bind request fields. [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html) [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html) | Compare a fixed S3 request digest and key scope offline. Query the active caller separately. [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html) | A verifier must preserve the same target through routing | Reject alternate path encodings at the records adapter and bind a generation |
| Who assumed? | STS issues expiring evidence after admission. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) | Match issuing caller, session name, source identity, tag constraints and expiry to a subsequent read | A queue needs a durable initiating subject after the credential disappears | Store a parent-session reference and independent delivery receipt |
| What survives replacement? | Principal references can resolve to durable IDs. [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) | Inspect approved role trust before deletion and after authorized recreation in a disposable account | Stable authorization needs a lifecycle identifier distinct from an editable display name | Tombstone IDs and compare generation at use |
| Which policy mattered? | Principal type and account relationship select the grant path. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) | Vary only the target principal form. Capture caller ARN and the exact owner-side statement | Aggregating all grants too early discards evidence needed to apply boundaries | Keep one candidate per typed path with statement locations |
| How is an API mapped? | Service tables publish actions, resource types and condition keys. [AWS services - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/reference_policies_actions-resources-contextkeys.html) | Compare HeadObject and ListObjectsV2 for the same bucket and inspect data event settings | The provider knows action dependencies and target ownership | Validate a versioned operation manifest when registering a route |
| How are fleet rules inherited? | SCPs constrain callers. RCPs apply to supported resources. [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html) [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) | Keep target and session fixed, compare one narrow member attachment before and after | A move can invalidate requests in both directions | Maintain separate hierarchy path revisions |
| What ends access? | Existing sessions, IAM policy changes and Identity Center withdrawal have separate controls. [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) | Record last successful effect, new issuance failure, refresh attempt and old-session failure | There are independent windows for issuance, data release and existing copies | Use an expiry bound, effect check and high-priority cutoff |
| Can a workload rotate? | Service providers deliver role credentials. [IAM roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html) [IAM roles for service accounts](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html) [Defining Lambda Event Function permissions with an…](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html) | Record the unchanged role identity and a later credential expiry through a protected harness | Credential lifetime can be shorter than process lifetime | Coalesce refresh requests with jitter and prohibit stale use |
| What did the provider do? | Management and data events have different coverage. [Working with CloudTrail event history](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/view-cloudtrail-events.html) [Logging data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html) | Compare operation, request ID, log selectors and delivery receipt | Evidence completeness depends on the collection path | Pair decisions with effect outcomes and monitor stream gaps |

In the chapters, **documented** means an AWS reference specifies the rule. **Observable** means a reader can compare a result through a published interface. All AWS predictions here are unexecuted. **Inference** explains a constraint common to comparable systems. **Proposal** identifies the new platform's contract. AWS storage engines, cache keys, decision RPC formats, cryptographic key hierarchy behind the STS token, internal scheduling, exact propagation bound and revocation protocol remain unknown in this study. Public resilience material establishes more than a purely hypothetical regional diagram. [Resilience in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/disaster-recovery-resiliency.html) [Troubleshoot IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html)

### Read the references in decision order

1. Begin with request structure, IAM identifiers and the Principal reference. Map the displayed caller to the durable principal and the ARN visible to a condition. Compare the original actor with the effective account. [How IAM works](https://docs.aws.amazon.com/IAM/latest/UserGuide/intro-structure.html) [IAM identifiers](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)
2. Reconstruct the signed message from the AWS signing guide and S3 example. Look at which headers the example commits to and why the slash in the sample secret matters. Verify presigning separately. The general example has a service-dependent payload profile. [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html) [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html) [Authenticating Requests: Using Query Parameters (AWS…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html) [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
3. Record which evidence reaches each exchange. The ordinary role request and token exchange with a SAML assertion or OIDC token have different authentication gates. Session tags, source identity, session policy and duration become inputs to a new request. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [AssumeRoleWithSAML](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html) [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) [GetFederationToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetFederationToken.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [Monitor and control actions taken with assumed roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html)
4. Read the evaluation overview, then the principal-specific enforcement rules and two-account logic. The overview's union and intersection pictures describe particular combinations. The detailed rules supply the direct-user, direct-session and wildcard exceptions. [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)
5. Follow action, resource type and condition-key links for the particular provider. Verify object ownership and data encryption. Identify the second operation before concluding that a simulator differs from a real request. [AWS services - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/reference_policies_actions-resources-contextkeys.html) [Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html) [Required permissions for Amazon S3 API operations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html) [Using server-side encryption with AWS KMS keys (SSE-KMS)](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html) [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html)
6. Check SCP evaluation at every level. Inspect applicable RCP services and the exemptions for organization policy types. Then inspect Identity Center assignments, permission sets, deprovisioning and current runtime access. [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html) [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) [Create, manage, and delete permission sets](https://docs.aws.amazon.com/singlesignon/latest/userguide/permissionsets.html) [Configure SAML and SCIM with Microsoft Entra ID and IAM…](https://docs.aws.amazon.com/singlesignon/latest/userguide/idp-microsoft-entra.html) [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html)
7. Use the security pillar for preventive, detective and response goals. For evidence compare IAM management logging, CloudTrail object selectors, Access Analyzer's trust zone and simulator limitations. [Security](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html) [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html) [Understand how IAM Access Analyzer findings work](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-concepts.html) [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html)

### Resolve disagreements by fixing the request

**Observation A.** Someone can read a bucket after a boundary change. First determine whether the principal is a user, a role or a session. Inspect the actual Principal and any wildcard-plus-condition path. Repeat in the same account with a role ARN, then with a direct session grant in a model fixture. A ceiling on identity-derived permission explains only the route to which it applies. Check a resource deny as a control. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)

**Observation B.** A user can still read after HR disables an account. Capture the old credential expiry and compare a new exchange with a read using the still-valid session. A presigned URL, service job and application token can have different effective principals. Check the provider, session issuer and delivery gate independently. [Revoke user access](https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html) [Disabling permissions for temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html) [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

**Observation C.** The simulator grants and a live read fails. Reconstruct the Region, endpoint policy, owner, actual credentials and all missing context. A policy simulation may omit relevant organization tests or role resource grants. Look for a failed key check or object ownership constraint. If an actual key is absent, do not substitute a guessed value in the simulation without marking it hypothetical. [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html)

**Observation D.** A session's permissions seem to grow after narrowing them. Check for a resource grant directly to the session, a different session issued during a refresh, session tags overriding role tags or a shared default policy revision change. Preserve both sets of policy bytes and the exact credential identifiers under restricted custody. [How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [CreatePolicyVersion](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicyVersion.html)

### Decision fixtures for an AWS-compatible engine

Fix one known object in a same-account bucket-owner-enforced, private general-purpose S3 bucket with SSE-S3. Use an IAM user U or an assumed session S of role R, caller and owner B unless specified. Read means GetObject on the exact object. No extra policies, special service paths, public grants, endpoint restrictions or organization restrictions apply except those specified. B and A are ordinary member accounts. An omitted optional limiter is absent. “Omit” means a configured policy allows a different operation. Each row is independent. Compile documents with `2012-10-17`.

| ID | Change from the fixture | Predicted AWS result and decisive fact |
| --- | --- | --- |
| 01 | U, no grants | Implicit deny |
| 02 | U, IAM group read only | Allow through inherited identity policy |
| 03 | U, inline allow and matching managed deny | Explicit deny independent of order |
| 04 | U, identity allow, boundary omits read | Deny on identity path |
| 05 | U, bucket directly grants U, boundary omits read | Allow through direct user path |
| 06 | U, case 05 with a matching explicit boundary deny | Deny |
| 07 | U, bucket names the account and no identity grant | Deny because account delegation is incomplete |
| 08 | S, R identity read with no optional limits | Allow |
| 09 | S, R identity read but its session scope omits read | Deny on identity path |
| 10 | S, bucket grants R ARN and R's identity policy is silent | Allow absent limiting omissions |
| 11 | S, bucket grants R ARN but boundary omits read | Deny |
| 12 | S, bucket grants R ARN but session policy omits read | Deny |
| 13 | S, bucket grants exact S ARN while both limits omit read | Allow through direct session grant |
| 14 | S, case 13 plus explicit identity deny | Deny |
| 15 | S, wildcard Principal and exact role ARN condition with boundary omission | Allow under documented wildcard form, assuming service acceptance |
| 16 | S, identity grant with restrictive bucket allow for another actor only | Allow in same account. A different allow alone supplies no veto |
| 17 | Federated-user session, bucket names its STS session directly, session scope omits read | Allow |
| 18 | Same federated caller, grant names the parent IAM user and session policy omits read | Deny |
| 19 | S from A has identity allow and no B consent | Deny on owner side |
| 20 | A session named by B but caller has no source authority | Deny on caller side |
| 21 | S from A has read, B grants its role read | Allow after both evaluations |
| 22 | Case 21 with an applicable deny on B's bucket | Deny |
| 23 | Case 21 with A's OU denying the operation | Deny at caller limit |
| 24 | Case 21 with B's applicable RCP denial | Deny at owner limit |
| 25 | B's SCP restricts only B principals. External A otherwise passes case 21 | That SCP alone cannot remove A's incoming permission |
| 26 | Role read, SCP allow-list excludes read at one OU | Deny even with allow at account |
| 27 | Role read, SCP and boundary both allow, remove role read | Deny because the ceilings supply no grant |
| 28 | Root of ordinary member, relevant explicit SCP deny | Deny for a covered action |
| 29 | Same-account key decrypt, only an IAM allow and no enabling key-policy path or grant | Deny under this key profile |
| 30 | Cross-account key-policy route admits role but caller lacks required IAM permission | Deny |
| 31 | A permits assumption and B omits matching trust | Deny at issuance |
| 32 | A lacks assumption authority, B trusts A | Deny at issuance |
| 33 | Same-account ordinary IAM user directly trusted in role, no other grant or limits | Admission possible through trust |
| 34 | Successful B role exchange, source has read and B role lacks it, no bucket path | Issuance succeeds. Subsequent read denied |
| 35 | Matching role, partner external ID differs from required value | Deny issuance |
| 36 | Request supplies session tags, trust lacks required tag authorization | Deny issuance |
| 37 | Role chaining requests 3601 seconds | Invalid duration even with a larger configured maximum |
| 38 | Role trust removed after credentials issued, data grants still match | Existing credential can still read. Fresh assumption fails after propagation |

[How AWS enforcement code logic evaluates requests to…](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html) [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) [Troubleshooting AWS KMS permissions](https://docs.aws.amazon.com/kms/latest/developerguide/policy-evaluation.html) [Grant a user permissions to switch roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_permissions-to-switch.html) [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [Revoke IAM role temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html)

For the next set start with one identity allow on the selected resource. Alter only that statement or the stated request. Treat an unmatched condition on the sole grant as implicit denial. “Reject” refers to the proposed production compiler when the AWS API's validation can vary.

| ID | Mutation | Expected result |
| --- | --- | --- |
| 39 | Action `S3:gEtObJeCt` and exact object | Matches |
| 40 | Resource ends `r7` instead of `R7` | Mismatch |
| 41 | `T1/*` and key `T1/a/b` | Matches across slash |
| 42 | `T1/?` and key `T1/R7` | Mismatch |
| 43 | GetObject and bucket ARN only | Mismatch |
| 44 | ListBucket and object ARN only | Mismatch |
| 45 | NotAction excludes GetObject on applicable objects | No read grant |
| 46 | NotResource excludes T2 objects for GetObject on T1 | T1 can match |
| 47 | StringEquals expected either Blue or Green, supplied Green | Matches |
| 48 | StringNotEquals with the same list and Green | Mismatch |
| 49 | StringEquals on missing principal tag | Mismatch |
| 50 | StringNotEquals on missing tag | Matches. Review whether missing should be admitted |
| 51 | ForAllValues:StringEquals request set absent | True even without facts |
| 52 | Case 51 plus Null false on that key | No match |
| 53 | ForAnyValue:StringEquals on absent key | No match |
| 54 | BoolIfExists on absent key | True. An Allow can become broader |
| 55 | Deny with StringNotEqualsIfExists and absent key plus independent allow | Explicit deny |
| 56 | NumericLessThan 10 at value 10 | False |
| 57 | DateLessThan at exact cutoff | False |
| 58 | IpAddress on known address within CIDR plus false transport test | Combined condition false |
| 59 | ArnLike on a source ARN but provider omitted that fact | No match |
| 60 | Variable in resource depends on absent username, without default | Intended equality cannot match |
| 61 | Tag list contains one allowed and one unapproved key | Any permits one match. All fails |
| 62 | Duplicate Effect, simultaneous Action and NotAction, or unknown operator | Reject at intake under the proposed compiler |
| 63 | Unknown service fact because evidence backend failed | Indeterminate in our platform. Block the effect |
| 64 | Generation changes between allow and release | Local commit gate rejects the old decision and reruns checks |
| 65 | Role deleted and recreated, old trust bound to immutable role ID | Fresh ID does not match prior binding |
| 66 | Same event delivered twice after a policy update | Local epoch and decision stay at the committed version |
| 67 | A dependent action lacks its required key grant | Whole provider operation fails |
| 68 | Revocation arrives after the first authorized stream chunk | Proposed worker checks before subsequent release and stops by its bound |

[Action](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_action.html) [Resource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html) [IAM policy elements: Variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html) [Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html) [Conditions with multiple context keys or values](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-logic-multiple-context-keys-or-values.html) [NotAction](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notaction.html) [NotResource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notresource.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [Required permissions for Amazon S3 API operations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html) [Release fence](../08-revocation/IMPLEMENTATION.md)

### Build a differential test from a row

Choose 04 and 05. Name the test actor, caller and owner, principal form, object generation and request context. Preserve a clean account baseline. Use the simulator for the identity half and compare with the narrowly scoped live resource-policy experiment using temporary role access for the analogous role case. The user row can remain a documented case without creating permanent credentials. For each alternative collect the exact grant shape and the policy generation observed by the administrator. Repeat after withdrawal and verify both a permitted control and forbidden operation. [SimulatePrincipalPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulatePrincipalPolicy.html) [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)

```json
{
  "fixture":"11",
  "callerAccount":"B",
  "ownerAccount":"B",
  "principalKind":"assumed-role",
  "grantTarget":"role-arn",
  "action":"s3:GetObject",
  "identity":"silent",
  "resource":"allow",
  "boundary":"omit",
  "expected":"deny",
  "observed":null
}
```

For a full harness create two projections from the same semantic fixture. Render the AWS policy and a candidate internal document. Record schema rejections separately. Poll the positive control before each single change. Classify results as admission failure, authentication failure, explicit deny, missing path, service prerequisite failure, success, unsupported or inconclusive. Retain redacted request IDs and the teardown record. Stop a rollout on any candidate allow where the authoritative comparison denies. Never widen the AWS sandbox to force agreement. [CLI assume-role](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role.html) [Validate policies with IAM Access Analyzer](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html)

A useful property suite permutes statement order, duplicates a statement with a fresh Sid, normalizes action case, substitutes missing keys and adds a matching deny. Under unchanged applicability, reordering preserves the verdict, an added applicable explicit deny always vetoes and narrowing a limit cannot increase the identity-derived path. Replacing a role principal with a session principal changes the grant class, so the last property cannot justify a claim across that substitution.

### API comparison register

Use the linked AWS action entries to check the closest public behavior behind the proposed REST adapter. Preserve source API pagination, asynchronous state, sensitive fields and retry semantics independently if you build an AWS client. The local GetEffectivePermissions operation enumerates a bounded universe. AWS simulation and last-used evidence answer narrower questions.

| Surface | Primary AWS references and engineering question |
| --- | --- |
| Directory | Which name and path fields can change, and what must be detached before deletion? [CreateUser](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateUser.html) [GetUser](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetUser.html) [ListUsers](https://docs.aws.amazon.com/IAM/latest/APIReference/API_ListUsers.html) [UpdateUser](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateUser.html) [DeleteUser](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DeleteUser.html) [CreateGroup](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateGroup.html) [AddUserToGroup](https://docs.aws.amazon.com/IAM/latest/APIReference/API_AddUserToGroup.html) [RemoveUserFromGroup](https://docs.aws.amazon.com/IAM/latest/APIReference/API_RemoveUserFromGroup.html) |
| Roles | Which edit changes permissions, trust or duration and which API carries the passed role? [CreateRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateRole.html) [GetRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetRole.html) [UpdateRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateRole.html) [DeleteRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DeleteRole.html) [UpdateAssumeRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateAssumeRolePolicy.html) [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) |
| Documents | Which revision will attachments use after changing the default? [CreatePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicy.html) [GetPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetPolicy.html) [CreatePolicyVersion](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicyVersion.html) [SetDefaultPolicyVersion](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SetDefaultPolicyVersion.html) [AttachRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_AttachRolePolicy.html) [DetachRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DetachRolePolicy.html) [PutUserPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_PutUserPolicy.html) [DeleteUserPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DeleteUserPolicy.html) |
| Key custody | Which operation can return the secret and which changes state? [CreateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateAccessKey.html) [UpdateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateAccessKey.html) [DeleteAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DeleteAccessKey.html) [GetAccessKeyLastUsed](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetAccessKeyLastUsed.html) |
| Issuance | Which operation requires an existing AWS principal and which verifies provider evidence? [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [AssumeRoleWithSAML](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html) [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) [GetFederationToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetFederationToken.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html) |
| Organization | How do you confirm asynchronous creation and effective attachment? [CreateAccount](https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateAccount.html) [CreateOrganizationalUnit](https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateOrganizationalUnit.html) [AttachPolicy](https://docs.aws.amazon.com/organizations/latest/APIReference/API_AttachPolicy.html) [ListAccounts](https://docs.aws.amazon.com/organizations/latest/APIReference/API_ListAccounts.html) |
| Diagnostics | Which API simulates a hypothetical grant, which produces a snapshot and which searches recorded events? [SimulatePrincipalPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulatePrincipalPolicy.html) [SimulateCustomPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulateCustomPolicy.html) [GenerateCredentialReport](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GenerateCredentialReport.html) [CLI lookup-events](https://docs.aws.amazon.com/cli/latest/reference/cloudtrail/lookup-events.html) |

### Execution evidence

Use the [run commands](IMPLEMENTATION.md) from the repository root. The authoring environment used Node 26.7.0, a synthetic logical clock and one process. The nine TypeScript teaching fragments also ran together with their shared imports. The signer reproduced the AWS S3 header example and checked encoded query, path, token and body variants. The integrated fixture passed nine numbered stages. The HTTP portion used an ephemeral loopback port. The identity registry, MFA result, issuer, service attestation, cache and policy stream are process fixtures. No AWS request was sent. [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html) [Modules: TypeScript  Node.js v26.15.1 Documentation](https://nodejs.org/api/typescript.html)

[Schema and negative fixtures](../../../playground/iam/aws/checks.sql) ran against a fresh in-memory PostgreSQL build via PGlite. The transaction checked a cross-account edge, subtype integrity, live name uniqueness, missing active policy revision and name reuse. Repeat under real runtime roles, concurrent connections and database restoration before accepting the persistence design. [PostgreSQL: Documentation: 18: 5.5. Constraints](https://www.postgresql.org/docs/18/ddl-constraints.html) [PostgreSQL: Documentation: 18: 5.9. Row Security Policies](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

| Verification level | Evidence available | Further acceptance gate |
| --- | --- | --- |
| Local program | Fixed signing comparison, policy assertions, role exchange and loopback provider tests | Verify dependency profile, new provider routes, throughput, key custody and multi-client behavior |
| Schema | Migration and rolled-back fixture transactions in embedded PostgreSQL | Test migrations, isolation under runtime roles, OU cycles, concurrent issuance, publication and failover |
| AWS worksheet | Eighteen comparison procedures with expected results | Run under isolated author, source and evidence profiles. Record fixture inventory, costs, Region, issue times, sanitized decisions and confirmed cleanup |
| AWS semantics | Vendor decision rules and proposed negative and differential cases | Evaluate complex same-account and session grants, anonymous paths, service roles, resource ACLs, trust, KMS grants, endpoint and organization exceptions independently |
| Production profile | Design targets and fault schedules | Exercise authentication middleware, durable queues, secret custody, workload attestation, failover, immutable archive, streaming and effect fencing |

### Author checks on the manuscript

The local authoring checks parsed all 24 Mermaid diagrams with the site's installed Mermaid library and compiled the three Markdown bodies with its Markdown extensions. Shell parsing covered the Bash fences. The SQL migration, rolled-back negative cases and illustrated active-version change ran in an embedded PostgreSQL engine. The key-use comparison distinguished a recently used key from an unused active fixture. A working example under this clock says nothing about service-wide propagation timing. Keep live measurement fields empty until the experiment actually runs.

### Compatibility and independent review

The demonstrator handles one records provider with a strict policy subset and a fixed signing route. It uses string principals and synthetic role bindings. It omits most AWS condition operators, variables, special grant paths, partitions, managed-service behavior, endpoint rules, raw AWS Query wire handling, SigV4a, streaming signatures, presigned request verification and automated credential sourcing. It deliberately caps all local grant paths. It cannot certify AWS permissions. Use the policy matcher for learning and the differential fixtures for an adapter backlog.

Ask an AWS reviewer to review the policy paths, current service catalogue, federation profile, organization exemptions, real event selection and worksheet cleanup. Ask a database and distributed-systems reviewer to challenge the publication transaction, lease bounds, cross-shard issue protocol and restore drill. Have a cryptography practitioner review signing profiles and issuer custody. A workforce administrator should demonstrate the mover and leaver cases independently. Record reviewer, date, exact revision, unresolved observations and resolution evidence in [the review register](../REVIEW.md) before promotion.
