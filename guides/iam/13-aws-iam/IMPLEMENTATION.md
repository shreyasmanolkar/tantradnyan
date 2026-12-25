---
title: "Module 13. Build a cloud IAM service and test AWS decisions"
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

# Module 13. Build a cloud IAM service and test AWS decisions

You maintain a service that releases a synthetic record to Ada's worker. Start with [the nine decision paths](README.md) and [Module 7's enforcement contract](../07-enforcement/IMPLEMENTATION.md). Bring SQL, TypeScript, HTTP and a way to run Node locally. Which authority can create a principal? How do you bind a request to its real owner and target? How will a deny reach an isolated reader? Can you reproduce the decision after every policy has changed?

Sections 13.22–13.26 specify an independent platform. Section 13.27 gives live AWS comparison procedures. Section 13.28 builds a local vertical slice. Use the local project without an AWS account. The proposed API is a contract for extending that project. Its full management surface and multi-Region data plane are design work. [Source boundaries](RESEARCH.md)

## 13.22 Assign each fact and decision to an owner

One account owns the records provider. A second owns the caller. The only permitted path to the content is through the provider. If the team exposes the underlying file store to every application, even a perfect IAM decision cannot protect R7. Start with private storage and one provider service identity. [Module 1](../01-axioms/README.md)

```mermaid
flowchart TD
  Admin[Administrative API] --> Tenant[Account and tenant service]
  Tenant --> Org[Organization governance]
  Admin --> Identity[Identity and groups]
  Identity --> Principals[Principal registry]
  Admin --> Policies[Policy registry]
  Policies --> Parser[Policy parser]
  Parser --> Validator[Policy validation and compilation]
  Admin --> Delegation[Role delegation]
  Validator --> Ledger[Committed state and outbox]
  Org --> Ledger
  Principals --> Ledger
  Delegation --> Ledger
  IdP[External IdP] --> Federation[Federation service]
  Agent[Workload identity service] --> Token[Token service]
  Federation --> Token
  Token --> Delegation
  Token --> Cred[Credential service]
  Client[Client] --> Auth[Authentication service]
  Cred --> Auth
  Auth --> PEP[Provider enforcement interface]
  PEP --> Registry[Resource registry]
  Registry --> ARN[ARN resolver and matcher]
  ARN --> PDP[Policy evaluation engine]
  Ledger -->|versioned distribution| PDP
  PEP --> PDP
  PDP -->|bound decision| PEP
  PEP --> Effect[Records storage]
  Ledger --> Audit[Audit event pipeline]
  PEP --> Audit
  Token --> Audit
  Audit --> Analysis[Access analysis]
  Ledger --> Analysis
```

These twenty responsibilities can live in a modular process initially. Split deployment units where custody, write authority, failure isolation or throughput requires it. In particular, a policy author should have no path to the secret custody process.

| Component | Owns and accepts | Publishes or rejects |
| --- | --- | --- |
| 1 Identity | Lifecycle transitions and same-account membership edges | Actor revisions. Reject a group as an authenticating caller |
| 2 Account and tenant | Namespaces, parent organization, activation and suspension | Tenant routing and state. Reject reuse of a closed account ID |
| 3 Principal registry | Immutable ID, name binding and tombstone | Principal generation. Reject a stale ID under a reused name |
| 4 Credentials | Key handles, factor bindings, key status, session expiry | Verification result. Reject revoked, unbound or expired evidence |
| 5 Authentication | TLS peer, signed request profile or authenticated browser ceremony | Verified actor and assurance. Reject conflicting authorities |
| 6 Federation | Trusted issuer, keys, audience, subject, replay profile and claims mapping | Internal subject and expiring facts. Block unknown issuers |
| 7 Temporary token issuer | Session ID, duration cap, source, tags and refresh | Temporary credential set only on committed issuance |
| 8 Policy registry | Immutable bytes, active pointer and reverse attachments | Version and impacted owners. Reject stale edits |
| 9 Parser | Policy kind and bounded syntax | Typed statements with source spans or parse errors |
| 10 Validator | Action catalogue, condition types, permitted selectors | Compiled profile and diagnostics. Block unsupported controls |
| 11 Evaluation | Snapshot, matched routes and vetoes | Decision bound to operation, evidence and maximum age |
| 12 Resource registry | Provider ownership, type, generation and authoritative tags | Versioned resource facts. Reject caller-supplied ownership |
| 13 ARN matcher | Service-specific parsing and pattern programs | Canonical reference and match reason. Reject ambiguous aliases |
| 14 Organization governance | Hierarchy, verified delegation and policy inheritance | Caller and owner paths with epochs. Reject cycles |
| 15 Delegation | Trust revisions, source authorization, allowed tags and chains | Bounded issuance approval tied to both accounts |
| 16 Workload identity | Attested deployment, instance, audience, role binding | Local delivery entitlement. Reject a moved workload |
| 17 Enforcement | Provider manifest, action expansion and final generation check | Effect receipt or refusal |
| 18 Audit | Admission, decision and effect facts with per-stream sequence | Protected append and delivery gap reports |
| 19 Access analysis | Revision snapshots, external relationships, actual use | Scoped findings, witness requests and uncertainty |
| 20 Administrative API | Authentication, authorization of edits, preconditions, retry keys | Committed revision or operation ID. Reject scope or hash mismatch |

**Bootstrap.** An offline, dual-approved provisioning ceremony creates the first tenant, root OU, recovery administrator, logging destination and minimal administrative policy. Permit one genesis transaction against an empty tenant. Disable the bootstrap path before exposing the listener. Require the normal policy check even for subsequent administrative edits. An editor cannot authorize a pending change using permissions contained in the change. For a recovery exercise remove the normal login route and verify the separately governed, time-limited recovery role can restore it with two approvals and an independent event.

**Register a service.** The records team owns the `records` namespace. Submit a manifest for `GET /records/{id}` that checks `records:Read` against a record, supports resource policies, accepts a tenant fact only from the object row and returns bytes. Declare a separate `records:Write` with compare-and-swap on generation. A security reviewer verifies the manifest against both route handlers. Test the denied read, the disallowed write, the list filter and every alternate delivery path. The local provider implements the read.

## 13.23 Persist identities and their authority

Use [schema.sql](../../../playground/iam/aws/schema.sql) as a reference PostgreSQL migration. Run it only in a new disposable database with PostgreSQL 15 or later. Use a database owner for DDL and separate runtime roles. The [rollback fixtures](../../../playground/iam/aws/checks.sql) deliberately trigger constraint violations. [PostgreSQL: Documentation: 18: 5.5. Constraints](https://www.postgresql.org/docs/18/ddl-constraints.html) [PostgreSQL: Documentation: 18: 5.9. Row Security Policies](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

```bash
psql -X -v ON_ERROR_STOP=1 -d iam13_scratch -f playground/iam/aws/schema.sql
psql -X -v ON_ERROR_STOP=1 -d iam13_scratch -f playground/iam/aws/checks.sql
```

Expect COMMIT on the first run, then completion of a DO block and ROLLBACK. To test a failure, change the negative fixture to reference a real local user in the destination group account. The guard exception should now fire. Recreate the disposable database before rerunning DDL.

```mermaid
erDiagram
  ORGANIZATION ||--|{ OU : contains
  OU ||--o{ ACCOUNT : locates
  ACCOUNT ||--o{ PRINCIPAL : owns
  PRINCIPAL ||--o{ CREDENTIAL : authenticates
  PRINCIPAL ||--o{ ATTACHMENT : receives
  POLICY ||--|{ REVISION : versions
  POLICY ||--o{ ATTACHMENT : grants
  ROLE ||--|| TRUST : requires
  ROLE ||--o{ SESSION : issues
  SESSION ||--o{ SESSION_TAG : carries
  ACCOUNT ||--o{ RESOURCE : owns
  RESOURCE ||--o{ RESOURCE_POLICY : delegates
  ACCOUNT ||--o{ AUDIT_EVENT : records
```

### Invariants stronger than a name lookup

| Aggregate and primary lookup | Physical constraint and access path | Responsibility of the write transaction |
| --- | --- | --- |
| Organization, OU, account | Tenant-scoped parent references, one root at most, sibling names and global twelve-digit account keys | Create root with organization. Lock hierarchy before walking proposed ancestors. Reject cycles, missing root, suspended targets and moves outside the tenant |
| Users, groups, roles, service principals, federated identities | Principal ID scoped by account, unique live name by kind, typed subtype foreign keys, unique issuer and subject binding per account | Insert exactly one subtype and registry row. Keep identifiers immutable. Verify issuer configuration and subject eligibility |
| Group memberships and account assignments | Composite keys keep a membership local. Assignment binds issuer, subject, account and target role in the same organization | Require an approved directory source. Remove obsolete edges before adding conflicting duties |
| Policies and versions | Active revision references the same policy with a deferred constraint. Original text preserves submitted evidence. Compiled form carries compiler version | Validate original bytes first. Insert the first revision before commit. Compare attachment kind with policy kind. Prohibit changes to old revisions |
| Attachments, boundaries, trust, organization and resource policies | Separate tables express cardinality. Reverse attachment index finds affected principals | Require one active trust for a usable role. Limit boundaries to supported actors. Check organization authority and target class. Pin session revisions |
| Credentials, access keys, MFA devices | Unique public key ID, authenticator binding references, indexed active owner and role session foreign keys | Long-lived key and password require an eligible user. Verify enrolled device and recovery evidence. Cap key life, bind session expiry and invalidate old factors |
| Role sessions, scope and tags | Target role and original caller have separate composite references. Parent session ties caller to a role. Session policies point at immutable versions | Authorize the only permitted cross-account join, constrain chain depth, preserve issuer and approved transitive tags. Check session and credential together |
| Resources and labels | Unique live ARN, owner and stable resource ID. Principal, session and resource tags have separate owners | Resolve using the provider. Increment generation on change. Validate tag authority and exact spelling |
| Audit, outbox, retries | Partition audit by event time and index by account and request. One outbox envelope per changed account epoch. Deduplicate by tenant, actor, operation and key | Include actor issuer in canonical actor ID. Store a non-secret result reference. Restrict app writers to insert, archive under separate custody |

[Schema](../../../playground/iam/aws/schema.sql) uses normalized subtypes. The foreign keys enforce account agreement even if a caller accidentally combines IDs. Enforce tenant visibility separately. Bind an authenticated account to a transaction-local setting and apply row-level security to every tenant table and partition reachable by runtime roles. A sample for one table follows. Use a non-owner, non-BYPASSRLS role, deny direct partition access and avoid arbitrary SQL on pooled connections. The service must control the setting. An attacker able to set it can select another tenant. [PostgreSQL isolation lab](../07-enforcement/IMPLEMENTATION.md) [PostgreSQL: Documentation: 18: 5.9. Row Security Policies](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

```sql
alter table principals enable row level security;
alter table principals force row level security;
create policy account_rows on principals
  using (account = current_setting('iam.account',true))
  with check (account = current_setting('iam.account',true));
```

A cross-account evaluator reads signed owner and caller projections through dedicated interfaces. Enforce provider identity, scope and purpose on those interfaces. Keep the public runtime role away from the projection builder. A legal hold keeps the old principal ID, credential handles and audit attribution. Release a name by marking the principal deleted only after closing all incident edges. Reusing a name must never reattach ID-bound grants.

### Commit a policy edit

Acquire locks in organization, account, principal and policy order. Read the writer's authority and expected revision under that transaction. Compare a canonical body hash with the retry record. Insert a compiled revision, conditionally advance the active pointer, increment account epoch, append an audit event and enqueue one change envelope before commit. Require one row for each conditional change. Here the parameters are tenant account, policy, old revision, new revision, validated bytes, compiled document, compiler, change ID, request ID and verified editor.

```sql
begin isolation level serializable;
select epoch from accounts where account=$1 and state='active' for update;
insert into policy_versions values ($1,$2,$4,$5,$6,$7);
update policies set active=$4 where account=$1 and policy=$2 and active=$3;
with changed as (
  update accounts set epoch=epoch+1 where account=$1 returning account,epoch
)
insert into outbox(account,epoch,change_id,payload)
select account,epoch,$8,jsonb_build_object('policy',$2::uuid,'version',$4::int)
from changed;
insert into audit_events values
  ($1,clock_timestamp(),$8,$9,$10,'SetDefaultPolicyVersion','committed',
   jsonb_build_object('from',$3::int,'to',$4::int));
commit;
```

This parameterized transaction illustrates a combined create-and-activate command. The adapter runs individual statements, verifies row counts, writes the retry record in the same transaction and rolls back on any mismatch. An existing-version switch omits the insert. Retry serialization failures from the beginning with bounded jitter. Publish after commit. An organization move must also advance an organization epoch and publish every affected path or a subtree invalidation. A rollback writes a fresh epoch even when it selects older content.

For issuance, capture caller and target epochs, check trust and parent session, reserve an operation ID and prepare a sealed secret with a short orphan timeout. Revalidate epochs when inserting session, scope, tags, handle, expiry and evidence atomically. Deliver only after commit. An interrupted response requires protected redelivery to the same authenticated recipient or revocation and a fresh issuance. Never replay secret bytes from an ordinary request log. A background reconciler retires orphan handles.

### Assign each store a failure contract

PostgreSQL owns relational constraints, publication order and the transactional outbox. Partition by home tenant, keeping each account's write set colocated. For very large organizations split account data by account ID, retain a small hierarchy authority and replace cross-shard foreign keys with verified references plus reconciliation. Keep a stable account-to-shard directory. A role issuance spanning shards needs a coordinated revision check or a short, fenced admission reservation.

Use Redis as an optional accelerator for compiled policies, request quotas and short-lived duplicate suppression. Persistent session state and revocation epochs need durable authority. Store immutable bundles, redacted reports and protected archives in versioned object storage. Use an ordered event stream for distribution, audit delivery and analysis. Rebuild derived indexes from a verified checkpoint and ordered changes. Never reconstruct a lost credential from the audit trail.

## 13.24 Specify the administrative and decision interfaces

AWS exposes named operations through IAM, STS and Organizations APIs. For example, inspect [GetRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetRole.html), [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) and [CreateAccount](https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateAccount.html). The following proposal uses JSON over HTTPS, versioned REST paths and explicit command names. Its naming makes comparison possible. A wire adapter would separately map AWS Query parameters, error documents, ARN formats, paging and signing profiles. [ListUsers](https://docs.aws.amazon.com/IAM/latest/APIReference/API_ListUsers.html) [UpdateAssumeRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateAssumeRolePolicy.html) [AttachRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_AttachRolePolicy.html) [CreatePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicy.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)

### Shared contract for every row

Prefix account paths with `/v1/accounts/{a}`, denoted `A`. Prefix organization paths with `/v1/organizations/{o}`, denoted `O`. `/v1` is implicit on other absolute paths. Substitute immutable IDs for lowercase path parameters. A path supplies the target and forms part of the request schema. Optional fields end in `?`. GET and DELETE use path and query only. All writes reject unknown fields and duplicate keys.

- **Authentication.** Admin requests use signed requests with verified active session token, tenant binding and TLS. Require recent MFA for human trust, grant, credential, account and organization changes. Approved automation needs a workload binding and approved change reference. Exchanges marked proof accept the listed credential at their special gate. Service calls marked provider require mutual TLS and a signed caller envelope. Report and audit reads require explicit evidence scopes.
- **Authorization.** Each row requires `namespace:Operation` on its named target unless the grant column specifies an alternative. Use `iam` for identities, policies, credentials and analysis, `sts` for exchanges, `org` for hierarchy, `audit` for evidence and `authz` for decisions. Create authorizes against the proposed canonical ARN and parent. Check both ends of a binding and supported requested tags. Cross-account access requires owner consent. Enforce all applicable limits and explicit denies. Self-service still checks its operation.
- **Types.** Account IDs are twelve digits. Other IDs are UUIDs. N is a case-folded unique name per account and type with 1–64 ASCII letters, digits or `_+=,.@-`. Tags are bounded string maps with reserved keys. P is a profile-validated policy of the expected kind. V is an integer revision. E is entity ID, name, state and revision. Ack returns request ID and committed epoch. Job returns opaque job ID and status URL. Session returns ID, access key ID, secret, token and UTC expiration once. Never list secrets.
- **Transport.** GET returns 200. Successful creates marked C return 201. Changes marked W return 200 with Ack or a named result. Asynchronous J returns 202 with Job. Issuance S returns 200 with one sensitive result and `Cache-Control: no-store`. All responses carry a request ID. Lists accept `limit` 1–100, optional opaque cursor and filters. Page contains items, snapshot revision and optional next cursor. Authenticate the cursor and bind it to caller, tenant, filter, sort and revision. Reauthorize each page. Reject an expired or changed snapshot with 409.
- **Retries.** Reads R are side-effect free apart from audit and throttling. C, W, S and J require `Idempotency-Key` scoped to actor and operation. Retain the request hash and public outcome for 24 hours in this design. Same key with a different request yields 409 Conflict. Check access before replay. W uses `If-Match` against the owner's current revision, including deletes. Replaying a committed key returns its original public receipt before retesting a superseded revision. An S retry after delivery returns 409 AlreadyIssued and the key ID for recovery. Never return the secret again. Reconcile before issuing another set.
- **Errors.** Return `{code, requestId, retryable, field?}`. Use 400 for malformed payload or invalid pair, 401 for bad proof, 403 for denial, 404 for absent or concealed object, 409 for duplicates or dependency conflicts, 412 for stale precondition, 422 for unsupported policy, 429 with Retry-After for throttling and 503 for unavailable authoritative state. Use 200 with a typed verdict for a successful simulation or evaluation that concludes Deny. A transport error blocks the effect.
- **Audit.** For each operation append an event named exactly as the operation, including unsuccessful attempts. Record request ID, actor chain, target IDs, prior and resulting revisions, result, time, region and the evidence column below. Jobs add started, completed or failed events under the same correlation ID. Denied authentication uses an unresolved actor. Redact authorization, assertions, MFA responses, URLs and secret material.

### Identities and roles

| Operation and purpose | Method and path | Input → response | Grant target, checks and specific errors | Evidence |
| --- | --- | --- | --- | --- |
| CreateUser registers an empty user | POST A/users | name:N, tags? → C E | Prospective user, unique live name or 409 | New PID |
| GetUser resolves current identity | GET A/users/{u} | path → R E with tags and boundary ID | User, live or 404 | Generation |
| ListUsers enumerates authorized rows | GET A/users | prefix?, limit?, cursor? → R Page of E | Account, validate prefix and bind filter or 400 | Count and snapshot |
| UpdateUser renames or relabels | PATCH A/users/{u} | name?, tags? → W E | User and tag rights for tag delta. Empty patch 400, collision 409 | Changed fields |
| DeleteUser tombstones | DELETE A/users/{u} | path → W Ack | User, reject active bindings or factors with 409 | Closed PID and cutoff |
| CreateGroup defines a local collection | POST A/groups | name:N → C E | Proposed group, duplicates 409 | Group ID |
| AddUserToGroup grants membership | PUT A/groups/{g}/users/{u} | empty → W Ack | Group and user, both live local types or 400. Existing edge succeeds | Membership IDs |
| RemoveUserFromGroup withdraws membership | DELETE A/groups/{g}/users/{u} | path → W Ack | Same pair. Missing edge succeeds for existing endpoints | Removed edge |
| CreateRole establishes admission | POST A/roles | name, trust:P, maxSeconds, tags? → C E | Role, trust principals must resolve, duration 900–43200 or 400 | Role and trust revision |
| GetRole inspects delegation | GET A/roles/{r} | path → R E with trust, duration, boundary | Role, retired 404 | Trust revision |
| UpdateRole changes future issuance | PATCH A/roles/{r} | maxSeconds?, description? → W E | Role, reject empty patch or duration outside bounds with 400 | Before and after maximum |
| DeleteRole retires a binding | DELETE A/roles/{r} | path → W Ack | Role, attached policies or live deployment references 409. Invalidate admission and sessions | Cutoff and generation |
| UpdateAssumeRolePolicy replaces trust | PUT A/roles/{r}/trust | trust:P → W Ack | Role, validate principal IDs and provider type or 422 | Trust diff ID |
| PassRole delegates to a service | PUT A/functions/{f}/execution-role | roleId → W Ack | `functions:Configure` on function and `iam:PassRole` on same-account role. Check service trust or 403 | Parent configuration event and passed role |

AWS PassRole is a dependent permission. The provider exposes the parent operation only. In the proposed adapter, enforce same-account binding and service trust when persisting the configuration. Inspect that parent operation when reconstructing the event. [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) [CreateRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateRole.html) [CLI update-assume-role-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/update-assume-role-policy.html) [GetRole](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetRole.html) [CLI list-groups-for-user](https://docs.aws.amazon.com/cli/latest/reference/iam/list-groups-for-user.html)

### Policies and credentials

| Operation and purpose | Method and path | Input → response | Grant target, checks and specific errors | Evidence |
| --- | --- | --- | --- | --- |
| CreatePolicy registers managed permissions | POST A/policies | name, kind, document:P → C E and active V | Prospective policy, supported kind and valid document or 422 | Content digest |
| GetPolicy inspects active metadata | GET A/policies/{p} | version? → R E, active V and selected document | Policy, unknown revision 404 | Selected V |
| CreatePolicyVersion stages an edit | POST A/policies/{p}/versions | document:P → C V | Policy, same kind, conflicting edit 412. Require If-Match on version collection | Candidate digest |
| SetDefaultPolicyVersion activates | PUT A/policies/{p}/default | version:V → W Ack | Policy, existing valid revision or 404 | Old and new V, attachment count |
| AttachRolePolicy adds a grant | PUT A/roles/{r}/policies/{p} | empty → W Ack | Role and authorized local identity policy or 422. Repeat same edge succeeds | Both IDs |
| DetachRolePolicy removes a grant | DELETE A/roles/{r}/policies/{p} | path → W Ack | Role and policy. Already detached succeeds | Removed IDs |
| PutUserPolicy upserts inline permissions | PUT A/users/{u}/inline/{name} | document:P → W Ack | User and inline name, identity grammar or 422 | Owner and digest |
| DeleteUserPolicy removes inline grant | DELETE A/users/{u}/inline/{name} | path → W Ack | User, missing document succeeds | Last revision |
| CreateAccessKey provisions an exception | POST A/users/{u}/keys | exceptionId, expires → S key ID and secret | User, active exception and future cap or 403. Slot limit 409 | Key ID and approver |
| DeleteAccessKey retires material | DELETE A/users/{u}/keys/{k} | path → W Ack | Owner and key. Require disabled state or 409 | Key ID and retirement |
| UpdateAccessKey pauses or resumes | PATCH A/users/{u}/keys/{k} | state: Active or Inactive → W Ack | Bound key, expired or retired reactivation 409 | State change |
| GetSessionToken adds assurance | POST /sessions/user | proof of signed user key, factorRef, response, seconds → S Session | Authentication gate, fresh bound challenge and permitted lifetime or 401. No new grant | Factor class and expiry |
| AssumeRole exchanges authority | POST /sessions/role | roleArn, name, seconds, scope?, tags?, externalId?, source?, mfa? → S Session and role session ARN | Signed caller, target trust, caller permission when required, tag and source admission. Excess chain duration 400 | Caller, target, parent, expiry and scope digest |
| AssumeRoleWithWebIdentity admits OIDC | POST /sessions/oidc | roleArn, token, name, seconds → S Session | Proof. Verify registered issuer, audience, subject and trust or 401/403 | Pseudonymous subject and provider |
| AssumeRoleWithSAML admits enterprise evidence | POST /sessions/saml | roleArn, providerArn, assertion, seconds → S Session | Proof. Check signature, audience, assertion ID reuse, times and trust or 401/403 | Issuer and assertion reference |
| GetCallerIdentity identifies a credential | GET /sessions/self | signed request → R account, ARN and principal ID | Authenticated session, expired 401. No further grant | Effective session |

Use AWS's operation-specific admission checks for a wire adapter. The reference platform adds mandatory change preconditions and its own issuance retry rule. For example, AWS CreateAccessKey returns the secret on creation, and GetSessionToken is authenticated with long-term credentials. [CreateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateAccessKey.html) [CreatePolicyVersion](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreatePolicyVersion.html) [AttachRolePolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_AttachRolePolicy.html) [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [AssumeRoleWithSAML](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)

### Decisions, organization and evidence

| Operation and purpose | Method and path | Input → response | Grant target, checks and specific errors | Evidence |
| --- | --- | --- | --- | --- |
| SimulatePrincipalPolicy evaluates a principal | POST A/simulations/principal | pid, checks, hypotheticalFacts? → R list of decisions | Principal and inspection scope. Invalid action or fact 400. Mark synthetic inputs | Actor and input revision |
| SimulateCustomPolicy tests candidates | POST A/simulations/custom | documents, checks, facts → R decisions and diagnostics | Account simulation right. Reject unsupported grammar 422 | Document digests |
| GetEffectivePermissions enumerates a finite projection | POST A/analysis/effective | pid, catalogueVersion, resourceIds, context, cursor? → R Page of decisions and unknowns | Principal and resources, stale snapshot 409 | Universe digest and coverage |
| EvaluateAccess supplies a provider decision | POST /decisions | callerEnvelope, operation, resourceId, generation, environment, nonce → R verdict, revisions, obligation, expires, decisionId | Provider binding for operation plus caller evaluation. Invalid envelope 401, stale generation 409 | Provider and statement locations |
| CreateAccount reserves a namespace | POST O/accounts | name, ou, ownerRef → J Job | Parent and org authority, conflicting owner or name 409 | Reserved ID and job |
| CreateOrganizationalUnit adds a branch | POST O/units | parent, name → C OU ID and revision | Parent, duplicate sibling 409 | Parent revision |
| AttachOrganizationPolicy restricts a subtree | PUT O/targets/{t}/policies/{p} | family: SCP or RCP → W Ack | Delegated scope and authorized policy, unsupported target 422 | Old and new path epoch |
| ListAccounts inventories governed accounts | GET O/accounts | ou?, state?, cursor?, limit? → R Page of account IDs, state and OU | Organization scope, invalid cursor 400 | Page count |
| GetAccessKeyLastUsed investigates a key | GET A/keys/{k}/usage | path → R time, service and region or unknown | Account credential reader, hidden key 404 | Key ID and watermark |
| GenerateCredentialReport requests a snapshot | POST A/reports | asOf? → J Job | Account report right, future time 400. On completion authorize GET A/reports/{job} separately | Cutoff and report ID |
| GetAuditEvents retrieves redacted evidence | GET A/events | from, to, actor?, requestId?, cursor?, limit? → R Page of events | Authorized evidence slice. Invalid or excessive interval 400 | Query scope and read count |

R over POST denotes a read-only calculation. Bound checks per call, require concrete operations and authorize each inspected target. Simulation accepts synthetic claims only in its isolated environment. EvaluateAccess obtains current owner, facts and revisions from trusted authorities. A simulation result never satisfies a provider gate. The AWS equivalents differ in protocol and completeness. [SimulatePrincipalPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulatePrincipalPolicy.html) [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) [ListAccounts](https://docs.aws.amazon.com/organizations/latest/APIReference/API_ListAccounts.html) [CreateOrganizationalUnit](https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateOrganizationalUnit.html) [AttachPolicy](https://docs.aws.amazon.com/organizations/latest/APIReference/API_AttachPolicy.html) [GetAccessKeyLastUsed](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetAccessKeyLastUsed.html) [GenerateCredentialReport](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GenerateCredentialReport.html) [CLI lookup-events](https://docs.aws.amazon.com/cli/latest/reference/cloudtrail/lookup-events.html)

**Example transcript.** Assume a verified account editor with revision 7 and the scope to create a role and attach one reviewed policy. Send `POST /v1/accounts/222222222222/roles` with a fresh UUID in Idempotency-Key and the following proposed platform document.

```json
{
  "name":"Reader",
  "maxSeconds":3600,
  "trust":{
    "Version":"2012-10-17",
    "Statement":{"Effect":"Allow","Action":"sts:AssumeRole","Principal":"ada"}
  }
}
```

Expect 201 and an opaque role ID with revision 1. Resolve the approved managed policy to its ID. PUT the attachment with `If-Match: "1"` and another key. Expect 200, a new epoch and role revision 2. Reissue the same PUT with the same key and body after a lost response. The receipt repeats. A different change based on revision 1 yields 412. GetRole then shows which binding to review. Race two independent edits from revision 2 and require exactly one success. A stale local read after that success must present an older revision or wait for the requested minimum.

### Implement the credential endpoints behind the same contract

Use the credential manager for a long-term key only after checking a documented exception and enrollment. Provision an unpredictable public ID and a protected secret. Store creation, state, expiry, verifier reference and usage independently. Return the secret once over the authenticated channel. Bind active sessions to the key generation that issued them in this proposed platform. Update last use asynchronously so telemetry failure cannot reactivate a key. Suspend by changing state and committing a withdrawal event. Deletion schedules destruction of the sealed handle after retention checks. The AWS API returns sensitive material at creation. [CreateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateAccessKey.html) [UpdateAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_UpdateAccessKey.html) [DeleteAccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_DeleteAccessKey.html)

For a proposed role exchange build a checklist from caller facts, source grant, target trust, any explicit denies, applicable organization limits and typed requested tags. An authorization to tag does not let the caller set protected directory attributes. Intersect requested scope with role-derived paths at use. Persist the authenticated actor and session parent. Use independent random opaque token material with authoritative server lookup. Limit this design's child expiration to the earlier of the approved child deadline and its parent's expiry. An AWS comparison must use AWS issuance and chain rules. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html)

A compatible administrative adapter must expose the inputs and outputs of session narrowing. For example, give the authenticated caller a verified role binding and an application-approved `records:Read` document. A successful `POST /v1/sessions/role` response returns an expiring credential set. Repeating the same data request under a scope containing only `records:Write` must fail even if STS admitted the session. Reject a requested Tenant switch before issuance. The local caller-supplied fourth argument to `assumeRole` demonstrates that rejection.

## 13.25 Distribute enforcement and make withdrawal measurable

**Proposal.** Start with remote regional decisions. Localize evaluation for high-rate reads where latency measurements justify the cost of version delivery and trustworthy execution. Publish the same interpreter and decision fixtures to both paths. Keep the final effect inside the provider's trust domain. AWS documents regional replicas and eventual consistency. The epochs, leases and budgets here specify our platform. [Resilience in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/disaster-recovery-resiliency.html) [Troubleshoot IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html) [Revocation model](../08-revocation/README.md)

```mermaid
flowchart LR
  W[Home account writer] --> C[Committed revisions and outbox]
  C --> X[Ordered account stream]
  X --> R1[Region one verified state]
  X --> R2[Region two verified state]
  R1 --> D[Regional decision pool]
  R1 --> L[Local compiled evaluator]
  R2 --> F[Failover decision pool]
  API[Service enforcement adapter] -->|sensitive call| D
  API -->|leased read| L
  API -->|after safe routing| F
  D --> Gate[Generation and expiry gate]
  L --> Gate
  F --> Gate
  Gate --> Store[Resource effect]
  Gate --> Log[Durable receipt]
```

**Wire contract.** On a mutually authenticated channel send a short-lived audience-bound assertion from the verifier, provider operation ID, nonce, request digest, resolved target ID and generation. A provider registered for records cannot assert KMS operations. The PDP independently resolves provider ownership and verifies input sources. Bind its authenticated response to provider, caller, request digest, exact target, operation, obligations, decision ID, revision vector, validity deadline and single-effect ID where required. Ignore decision headers arriving from the public network. If the route needs an unknown obligation, refuse it.

**Effect protocol.** For R7, the provider reads generation 12 and the tag revision in one consistent view. It obtains an allow bound to generation 12. At use it checks deadline, current generation and required epochs in the same transaction as accepting a release job. If tags changed to T2, reload and evaluate again. Before transmission a worker repeats the check for the destination and exact source version. Place the effect ID under a unique constraint at the destination. A recorded admission without a delivery receipt needs reconciliation. For a stream, authorize before each bounded chunk and stop on expired evidence. Bytes already delivered cannot be recalled. [Effect contract](../01-axioms/IMPLEMENTATION.md)

### Publish one revision and recover gaps

```mermaid
sequenceDiagram
  participant A as Writer
  participant D as Database
  participant E as Event stream
  participant R as Regional consumer
  participant P as Provider
  A->>D: Compare revision and write policy, audit and outbox
  D-->>A: Commit epoch 42
  D->>E: Relay publishes account and epoch
  E->>R: Change 42 with parent 41
  alt Current epoch is 41
    R->>R: Verify manifest, compile and atomically swap
    R-->>P: Minimum epoch 42 and cache eviction
  else Current epoch is 39
    R->>R: Mark gap and stop stale admission
    R->>D: Fetch verified checkpoint and suffix
    D-->>R: Consistent bundle
    R->>R: Verify lineage and replace snapshot
  end
  P->>R: Request with minimum revision
  R-->>P: Fresh bound result or unavailable
```

A relay can crash after sending. Deduplicate by account and epoch. Equal epoch with different content is an integrity incident. Block the stream pending reconciliation. Discard older notifications after validating the lineage. An independently polled watermark or expiring freshness lease detects a lost final event. A stream that appears quiet could be disconnected. A crashed evaluator boots with empty grants until it verifies its checkpoint and current floor.

A cross-account request needs a vector including caller, owner, both organization paths, credential and session epoch, active attachments, resource generation, condition evidence, provider manifest and compiler revision. Compare componentwise with the required floors. Pin a manifest that identifies a consistent set of revisions. An uncoordinated combination of old trust and new permissions can create a grant that never existed together. For high-impact transitions serialize the relevant authorities or use a versioned admission transaction across shards. When compatible revisions are unavailable, block.

**Cache design.** Cache immutable compiled bundles by owner, policy ID, revision, compiler and manifest. Fetch resource facts by account, stable identifier and generation. Prefer compiling once and evaluating each request. A whole-decision cache must also include principal and session, action, resolved ARN, context digest, both governance paths, credential status and every dependency revision. Its deadline is the earliest of credential expiry, evidence expiry, next condition transition, propagation lease and service limit. Never cache the decision past a transition such as a date-based deny. A revocation index and generation check still run on a hit. Avoid shared caches for unbounded or caller-specific predicates.

| Decision location | Good fit | Cost and failure behavior |
| --- | --- | --- |
| One synchronous authority | Initial service, sensitive mutations and simulations | Central read pressure and network latency. Losing the path blocks dependent effects |
| Regional PDP fleet | Many services with common policy profile | Extra hop. Warm compiled state and tenant-aware queues protect the tail |
| Provider-local evaluator | Very frequent reads, stable small working sets and controlled release cadence | More copies, memory and rollout risk. Require verified bundles, compatibility attestations and expiring leases |

### Calculate a stop bound

Suppose each region can renew a read lease only from an authority that checks the latest committed revocation watermark. At 10:00:00 an operator commits a suspension. The last lease can live 5 seconds. Reserve 250 ms for total clock error and 500 ms for the maximum uninterruptible release interval. An isolated provider must stop by 10:00:05.750 under those assumptions. The ordinary path may observe the change sooner. Include queue waiting, retry and streaming if they evade the final check. Never add an independently refreshed decision TTL to the lease. If a disconnected cache can renew its own lease, this bound fails.

For an emergency, freeze new issuance, advance a high-priority credential or principal cutoff and require a current authoritative check at the effect for the protected class. Fence any reader that cannot acknowledge the new floor or prove lease expiry. Track last permitted effect across Regions and restore issuance only after approved containment. For a zero-tolerance write use a serializable gate shared by revocation and effect acceptance. A remote release needs a receiving authority that also honors withdrawal. [Stop schedule](../08-revocation/IMPLEMENTATION.md)

### Size the service

Assume 40,000 operations per second in one Region, three checks each and 100 microseconds of measured-in-the-future CPU budget per check. Demand would be 12 CPU-seconds each second. At 50% planned utilization reserve 24 equivalent cores for evaluation. To retain that capacity after losing one of three equal zones provision 12 per zone. At 600 bytes per decision event, 120,000 events/s generates 72 MB/s before replication. One event per operation reduces volume but must preserve check references. These are planning assumptions. Measure cold builds, fan-out, object lookups, condition cardinality and p99 latency before sizing.

Set an initial 15 ms p99 internal decision target. Allocate 3 ms to transport, 3 to context, 5 to policy retrieval and evaluation and 4 to durable admission evidence. Measure the end-to-end distribution under load because stage percentiles do not add. Scale stateless workers horizontally by queue delay and CPU. Partition streams by tenant and split hot accounts into deterministic shards with a common account fence. Limit compiler, analysis and interactive traffic separately. Apply pre-authentication peer budgets, then authenticated tenant and operation quotas. Reserve a recovery queue and throttle noisy tenants before they consume it.

## 13.26 Keep the authority safe during failure

**Custody.** Terminate TLS at a trusted component that preserves signed inputs. Reauthenticate on internal hops. Encrypt replicas, logs and backups with separately controlled keys. A password verifier can store a slow, salted one-way representation with a versioned cost profile. Use a vetted password library. A symmetric request verifier needs the signing capability. Keep a wrapped per-credential secret or a nonexportable MAC handle behind a key management service or hardware security module (HSM). Domain-separate handles by tenant, purpose and version. Restrict the verify interface to the authenticated verifier. Keep secret material, session tokens and assertion bodies outside distributed traces, cache dumps, diagnostic errors and audit. [Key operations](../03-cryptography/IMPLEMENTATION.md) [SEC08-BP01 Implement secure key management - Security…](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/sec_protect_data_rest_key_mgmt.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)

Enroll phishing-resistant MFA where supported. Require a fresh challenge bound to intent for sensitive edits, throttle failures per account and device and separately review recovery. Keep federation validation profiles issuer-specific. For OIDC check signature against the configured issuer's keys, allowed algorithm, issuer, audience, subject, time and application nonce where required. For SAML validate the exact signed assertion consumed, audience, destination, time and replay ID. Keep a bounded key cache, single refresh on an unknown identifier and refuse untrusted claims on outage. [Federation workbook](../05-federation/IMPLEMENTATION.md)

| Failure or abuse signal | Immediate safe response | Recovery proof |
| --- | --- | --- |
| Tenant routing error, pool reuse or principal collision | Stop affected shard, reject mixed facts, preserve request IDs | Reuse one connection under two runtime tenants and prove both forbidden joins fail |
| Registry or hierarchy split brain | Fence the superseded writer using a quorum-backed term. Reject cycles and conflicting commits | Compare term, hierarchy epoch, tombstones and outbox high-water mark after promotion |
| Secret service, issuer or hardware partition | Stop issuance and verification that needs unavailable evidence. Reuse only independently valid leases | Test spare key-service capacity and dual-approved restoration of a wrapped fixture |
| Credential theft or factor reset anomaly | Block evidence, gate recovery, correlate issue and usage patterns | New sessions fail, old sessions fail by cutoff and a replacement succeeds under a new binding |
| Token service refresh storm | Jitter early refresh, coalesce by workload and reject excess calls with backoff | No credential accepted past expiry. Confirm recovery with staggered clients |
| Invalid trust, compiler bug or catalogue change | Quarantine revision. Retain prior safe version only while its lease and minimum epoch permit it | Replay recorded allow and denial cases through both versions before selecting a fix |
| Stalled cache or missing organization event | Reject unsafe reads when required watermark is missing. Rebuild from verified snapshot | Inject duplicate, missing final and reordered events. Check stop time and recovery across OU moves |
| Partial provider outage or bypass route | Require the same provider gate on queues, workers, list, export and retries | Compare accepted decisions with effect IDs and verify a failed recheck cannot release data |
| Region outage or saturated evaluator | Route to a healthy owner with current revisions. Bound queue depth and reject on timeout | Fail over at peak rate with one zone absent and compare response distribution and denials |
| Audit backlog or archive outage | Buffer in a bounded durable spool. Stop protected operations when evidence cannot be reserved | Verify sequence continuity and effect correlation after replay. Test missing segment detection |
| Analyzer lag or unsupported predicates | Mark coverage unknown and prevent automated deletion | Compare a changed policy and known cross-account witness at matching catalogue versions |
| Backup restores a revoked key | Isolate restore, replay revocations beyond backup and advance generation before reconnecting | Attempt access with an old test session and a valid new one. Require denial and success respectively |

**Availability and recovery exercise.** Assign a home writer with synchronous replicas across zones. Publish snapshots independently to a standby Region. In a design with asynchronous cross-Region replication, set a target recovery point of one minute for ordinary configuration and an objective of 30 minutes to restore writes. Record replication lag. Revocation, tombstones and key cutoffs need an independent surviving authority. If their latest state cannot be reconstructed, block that tenant or invalidate the whole pre-restore credential generation. A 60-second backup interval alone cannot enforce zero lost revocations.

1. Record both account epochs and an intentionally withdrawn session. Take encrypted base backup and retain the transaction log under separate custody. Protect recovery keys and test restore rights before the exercise.
2. Stop delivery to the secondary. Commit a deny. Isolate the writer. Promote only after obtaining a new exclusive term and loading the independent suspension floor. Verify the isolated writer cannot publish.
3. Restore into an isolated namespace. Replay committed changes, validate the account graph, outbox, active revisions, issuer generations and audit sequence. Rebuild caches cold. Compare both probes before opening one canary account.
4. Measure lost accepted edits, last unauthorized effect, recovery time, decision availability and duplicated effects. Reconcile ambiguous requests by operation ID. Recover the old Region as a follower from the new term.

**Evidence pipeline.** Write a decision receipt before release, then an effect or failure receipt with the same decision ID. Include principal ID, issuer, parent session ID, source, action, owner, resource generation, condition presence and trusted fact references, policy and manifest versions, result, elapsed time, correlation ID and effect ID. Partition delivery by tenant and producer, deduplicate event IDs, compare stream sequence numbers and periodically export signed manifests to independently administered write-once storage. Verify stored digests against the independent manifests. Separate signing, deletion and reading authority. Apply retention by event class and jurisdiction. A privileged database owner can rewrite a normal table. Test the independent archive by restoring a known segment and reconciling its event count. [Validating CloudTrail log file integrity](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html) [Module 9](../09-governance/IMPLEMENTATION.md)

To find external access, index grants by owner and principal domain, traverse trust and supported action edges with a bounded graph search, intersect conditions and check every proposed witness through the evaluator. Mark timeouts, dynamic claims and unsupported services unknown. To answer “unused,” join the inventory of active credentials to successful authentication events by key ID, then to effect receipts. An absent observation is actionable only under a complete observation window. A simulation answers a hypothetical request. A finite effective-permission report must publish the catalogue, resource set, context assumptions, timestamp and exclusions.

## 13.27 Compare predictions with AWS in a disposable environment

**Scope and custody.** These are live comparison procedures. Use AWS CLI v2, Bash, jq, a private working directory and synthetic objects. The account owner supplies temporary workforce profiles `lab-author` and `lab-source` with known immutable role ARNs in B and A respectively. Use a separate read-only audit profile `lab-evidence` in B. Ask the lab operator for accounts excluded from unrelated data, approved names and an expiry for cleanup. Only the designated organization operator runs step 13. Role issuance, objects, logs, analysis and compute may incur charges. Keep the sandbox's recovery session separate. [Configuring IAM Identity Center authentication with the…](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html) [CLI create-role](https://docs.aws.amazon.com/cli/latest/reference/iam/create-role.html) [CLI lookup-events](https://docs.aws.amazon.com/cli/latest/reference/cloudtrail/lookup-events.html)

Preconfigure `lab-source` as a named role profile with refreshable upstream credentials. The source role in A needs only `sts:AssumeRole` on the exact B role below. For a direct B test the author role also needs the scoped assumption and tag operations in B. Use a lab-specific operator policy permitting only the IAM users, group, policies and roles in this worksheet, permission-boundary operations, policy versions, simulation and cleanup. Scope S3 create, policy, synthetic prefix, list and delete rights to one new lab bucket. Keep role creation and policy editing out of the learner runtime role. The evidence reader needs scoped metadata reads, history, simulator and analyzer validation. Ask the operator to perform steps that exceed learner scope. Stop if a preflight account or role differs.

Use a commercial us-east-1 sandbox, an unversioned, empty general-purpose bucket with default SSE-S3 encryption and bucket-owner-enforced ownership. Keep all Block Public Access settings enabled. Require the operator to verify the two role ARNs, path included. Generate a fresh suffix of lowercase letters and digits. Set these variables in a clean shell without ambient access key variables. The following IDs are placeholders.

```bash
set -euo pipefail
set +x
umask 077
export AWS_REGION=us-east-1 AWS_PAGER=""
A=111111111111
B=222222222222
LOCAL=arn:aws:iam::$B:role/LabAuthor
REMOTE=arn:aws:iam::$A:role/LabSource
suffix=replacewithuniqueid
test "$suffix" != replacewithuniqueid
[[ "$suffix" =~ ^[a-z0-9]{6,24}$ ]]
lab=iam13-$suffix
bucket=$lab-$B
role=arn:aws:iam::$B:role/$lab
obj=arn:aws:s3:::$bucket/T1/R7
work=$(mktemp -d)
cd "$work"
admin() { aws --profile lab-author "$@"; }
audit() { aws --profile lab-evidence "$@"; }
test "$(admin sts get-caller-identity --query Account --output text)" = "$B"
test "$(audit sts get-caller-identity --query Account --output text)" = "$B"
test "$(aws --profile lab-source sts get-caller-identity --query Account --output text)" = "$A"
admin sts get-caller-identity
aws --profile lab-source sts get-caller-identity
```

For every test record the sanitized request, principal, time, policy revision, positive control and denial code. Repeat reads after a change until the observations converge. Set a local stop time such as two minutes for propagation checks and investigate delays. A 401-equivalent signature failure, expired token, wrong Region or DNS failure cannot count as a policy denial. Use known objects. The function below accepts only an AWS denial for a selected call. [Troubleshoot IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html) [CLI get-caller-identity](https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html) [CLI get-object](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html)

```bash
expect_denied() {
  if "$@" > /dev/null 2>failure.log; then
    echo "Unexpected success" >&2
    return 1
  fi
  grep -Eq '\(AccessDenied(Quiet|Exception)?\)' failure.log
}
```

### 1. Identify a user and an inherited path

```bash
admin iam create-user --user-name "$lab"
admin iam create-group --group-name "$lab"
admin iam add-user-to-group --user-name "$lab" --group-name "$lab"
admin iam list-groups-for-user --user-name "$lab" --query 'Groups[].Arn'
admin iam get-user --user-name "$lab" --query 'User.[Arn,UserId]'
```

Expect one group and distinct ARN and unique ID. Compare the ID with a later CloudTrail creation event. The synthetic user needs no password or access key. A missing group immediately after the write warrants a bounded read retry. [CLI create-user](https://docs.aws.amazon.com/cli/latest/reference/iam/create-user.html) [CLI create-group](https://docs.aws.amazon.com/cli/latest/reference/iam/create-group.html) [CLI add-user-to-group](https://docs.aws.amazon.com/cli/latest/reference/iam/add-user-to-group.html) [CLI list-groups-for-user](https://docs.aws.amazon.com/cli/latest/reference/iam/list-groups-for-user.html)

### 2. Create and attach a managed policy

Create the bucket once with the operator's reserved, globally unique name. In us-east-1 CreateBucket can have special behavior for names you already own. Confirm absence from the operator inventory before creating. Stop on any collision and choose a new suffix. Use the default encryption profile stipulated above. [CLI create-bucket](https://docs.aws.amazon.com/cli/latest/reference/s3api/create-bucket.html) [CLI put-object](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html) [Controlling ownership of objects and disabling ACLs for…](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html)

```bash
admin s3api create-bucket --bucket "$bucket"
admin s3api get-public-access-block --bucket "$bucket"
echo fixture > R7
admin s3api put-object --bucket "$bucket" --key T1/R7 --body R7
admin s3api put-object --bucket "$bucket" --key T2/R7 --body R7
cat > read.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":"s3:GetObject","Resource":"$obj"}
]}
EOF
policy=$(admin iam create-policy --policy-name "$lab" --policy-document file://read.json \
  --query Policy.Arn --output text)
admin iam attach-group-policy --group-name "$lab" --policy-arn "$policy"
admin iam list-attached-group-policies --group-name "$lab"
```

Expect exactly one attachment to the fixture group. The user has an identity path to the T1 object. A separate simulation in step 16 tests the path. [CLI create-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/create-policy.html) [CLI attach-role-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/attach-role-policy.html)

### 3. Write custom statements and predict each match

```bash
jq --arg obj "$obj" '.Statement += [{"Effect":"Deny","Action":"s3:GetObject","Resource":$obj}]' read.json > stop.json
jq '.Statement[0].Action="s3:ListBucket"' read.json > mismatch.json
admin accessanalyzer validate-policy --policy-type IDENTITY_POLICY \
  --policy-document file://mismatch.json --query 'findings[].findingType'
```

The mismatch pairs a list operation with an object. Inspect diagnostics and use the simulator to establish whether the statement grants the intended check. To correct it, set the resource to `arn:aws:s3:::BUCKET` and constrain `s3:prefix` for the list operation. Retain the separate GetObject grant. [CLI validate-policy](https://docs.aws.amazon.com/cli/latest/reference/accessanalyzer/validate-policy.html) [Amazon S3 - Service Authorization Reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html)

### 4. Test an explicit deny

```bash
simulate() {
  admin iam simulate-custom-policy --policy-input-list "file://$1" \
    --action-names s3:GetObject --resource-arns "$obj" \
    --query 'EvaluationResults[0].EvalDecision' --output text
}
test "$(simulate read.json)" = allowed
test "$(simulate stop.json)" = explicitDeny
test "$(simulate mismatch.json)" = implicitDeny
```

Compare statement matches with the baseline in `read.json`. Change the order of the two statements in a copy of stop.json and repeat. Expect the same explicit veto. The simulator evaluates the supplied scenario. Check the live role separately. [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) [SimulatePrincipalPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulatePrincipalPolicy.html)

### 5. Prepare a permissions boundary

```bash
jq --arg arn "arn:aws:s3:::$bucket" \
  '.Statement[0] |= (.Action="s3:ListBucket" | .Resource=$arn)' read.json > ceiling.json
boundary=$(admin iam create-policy --policy-name "$lab-cap" \
  --policy-document file://ceiling.json --query Policy.Arn --output text)
```

Before attaching it, predict the result for the synthetic role with only the read grant. The grant permits GetObject while the ceiling permits only ListBucket. No action survives that identity path. Use the live comparison in step 6 before adding any resource grants. [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html) [CLI put-role-permissions-boundary](https://docs.aws.amazon.com/cli/latest/reference/iam/put-role-permissions-boundary.html)

### 6. Create and assume the role, then apply the boundary

```bash
cat > trust.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Principal":{"AWS":"$LOCAL"},"Action":"sts:AssumeRole"}
]}
EOF
admin iam create-role --role-name "$lab" --assume-role-policy-document file://trust.json
admin iam attach-role-policy --role-name "$lab" --policy-arn "$policy"
admin iam list-attached-role-policies --role-name "$lab"

with_role() (
  rm -f issuance.ok
  source_profile=$1
  shift
  response=$(aws --profile "$source_profile" sts assume-role --role-arn "$role" \
    --role-session-name "reader-$suffix" --duration-seconds 900 "$@" --output json) || return 1
  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
  AWS_ACCESS_KEY_ID=$(jq -er '.Credentials.AccessKeyId' <<<"$response") || return 1
  AWS_SECRET_ACCESS_KEY=$(jq -er '.Credentials.SecretAccessKey' <<<"$response") || return 1
  AWS_SESSION_TOKEN=$(jq -er '.Credentials.SessionToken' <<<"$response") || return 1
  jq '{expiry:.Credentials.Expiration,session:.AssumedRoleUser.Arn}' <<<"$response" || return 1
  unset response AWS_PROFILE
  aws sts get-caller-identity --query Arn || return 1
  echo issued > issuance.ok
  aws s3api get-object --bucket "$bucket" --key T1/R7 result || return 1
  cmp R7 result
)
with_role lab-author
admin iam put-role-permissions-boundary --role-name "$lab" --permissions-boundary "$boundary"
expect_denied with_role lab-author
test -s issuance.ok
admin iam delete-role-permissions-boundary --role-name "$lab"
with_role lab-author
```

Use a private, single-user shell with process inspection restricted. The subshell holds short-lived credentials only. Keep shell tracing off. A denial during AssumeRole alone fails the experiment. Confirm a B Reader session ARN printed before the denied GetObject. Each credential and read check returns immediately on failure. [CLI create-role](https://docs.aws.amazon.com/cli/latest/reference/iam/create-role.html) [CLI assume-role](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role.html) [CLI list-attached-role-policies](https://docs.aws.amazon.com/cli/latest/reference/iam/list-attached-role-policies.html) [CLI put-role-permissions-boundary](https://docs.aws.amazon.com/cli/latest/reference/iam/put-role-permissions-boundary.html)

### 7. Observe the three-part credential

Use the role function on a successful read. Print only the expiry and session ARN as above. In a copy of the subshell unset AWS_SESSION_TOKEN immediately before the service call, keeping the temporary key ID and secret set. Expect invalid temporary credential evidence. Restore the original function and repeat. Distinguish this authentication failure from the authorization denial at step 6. Scrub any diagnostic log. [Use temporary credentials with AWS resources](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_use-resources.html) [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)

### 8. Require both accounts

Have A's operator grant exactly `sts:AssumeRole` on `$role` to the reserved source role. Before changing B, use the following identity-only probe. It requests just the assumed ARN in the output. Expect failure in trust. Ensure A has no unrelated grant or deny. [IAM tutorial: Delegate access across AWS accounts using…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_cross-account-with-roles.html) [CLI assume-role](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role.html)

```bash
probe() {
  aws --profile lab-source sts assume-role --role-arn "$role" \
    --role-session-name "source-$suffix" --duration-seconds 900 \
    --query AssumedRoleUser.Arn --output text
}
expect_denied probe
jq --arg source "$REMOTE" '.Statement += [{
 "Effect":"Allow","Principal":{"AWS":$source},"Action":"sts:AssumeRole"
}]' trust.json > both.json
admin iam update-assume-role-policy --role-name "$lab" --policy-document file://both.json
probe
with_role lab-source
```

Confirm B owns the resulting ARN. Have A's operator temporarily withdraw the isolated caller grant and repeat probe. Expect denial after propagation. Restore it for the partner variant in the case studies, or remove it and restore the original trust immediately. [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) [CLI update-assume-role-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/update-assume-role-policy.html)

### 9. Bind OIDC to a disposable workload

Use a dedicated private test repository with a protected main branch, trusted workflow editors and no untrusted jobs. Require GitHub Actions OIDC with no environment override for this specific subject example. An operator reviews the issuer and any existing provider. Reuse a preapproved matching provider. Create one only in an account without that issuer and record ownership for cleanup. Use the console IAM → Identity providers → Add provider → OpenID Connect, issuer `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`. Verify the ARN by listing providers. [Create an OpenID Connect (OIDC) identity provider in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html) [OIDC federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_oidc.html) [IAM and AWS STS condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_iam-condition-keys.html) [CLI list-open-id-connect-providers](https://docs.aws.amazon.com/cli/latest/reference/iam/list-open-id-connect-providers.html)

```bash
repo=REPLACE_OWNER/REPLACE_REPOSITORY
issuer=token.actions.githubusercontent.com
admin iam list-open-id-connect-providers
cat > web.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Principal":{"Federated":"arn:aws:iam::$B:oidc-provider/$issuer"},
  "Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{
   "$issuer:aud":"sts.amazonaws.com",
   "$issuer:sub":"repo:$repo:ref:refs/heads/main"
  }}}
]}
EOF
admin iam create-role --role-name "$lab-web" --assume-role-policy-document file://web.json
admin iam attach-role-policy --role-name "$lab-web" --policy-arn "$policy"
```

Replace the repository and account placeholders before use. Confirm the actual subject format with the issuer administrator. Subject customization and repository ID formats can change the expected value. For an isolated job with `id-token: write` and no other repository grants use a fresh runner, an approved OIDC credential action pinned by the operator to a reviewed commit, `role-to-assume` set to the created web role and `aws-region` set to us-east-1. Run `aws sts get-caller-identity --query Arn` and `aws s3api get-object --bucket BUCKET --key T1/R7 result` within that job. Expect the web role ARN and fixture. A separately approved test branch with an otherwise identical job must fail issuance. Check issuer, audience and subject before changing trust. Delete both workflows after testing. An independently provisioned token-file adapter can instead supply AWS_ROLE_ARN and AWS_WEB_IDENTITY_TOKEN_FILE to a supporting SDK. [AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) [Create an OpenID Connect (OIDC) identity provider in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html) [CLI assume-role-with-web-identity](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role-with-web-identity.html)

For an explicit provider exchange the following dispatch-only workflow uses a token file on an approved ephemeral runner with Bash, curl, jq and AWS CLI v2. Set repository variables `LAB_WEB_ROLE` and `LAB_BUCKET` to the created role ARN and bucket name. Approve each ref in advance. Disable step debugging. This job has no checkout and no inputs from pull requests. Configure the repository subject format before applying the matching trust. Use the issuer's current claim rules when diagnosing an unexpected subject. [Configuring OpenID Connect in Amazon Web Services -…](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) [OpenID Connect reference - GitHub Docs](https://docs.github.com/en/actions/reference/security/oidc) [Workflow syntax for GitHub Actions - GitHub Docs](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) [CLI assume-role-with-web-identity](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role-with-web-identity.html)

```yaml
name: IAM fixture
on: workflow_dispatch
permissions:
  id-token: write
jobs:
  check:
    runs-on: ubuntu-latest
    env:
      AWS_REGION: us-east-1
      AWS_ROLE_ARN: ${{ vars.LAB_WEB_ROLE }}
      BUCKET: ${{ vars.LAB_BUCKET }}
    steps:
      - name: Exchange and check the synthetic record
        shell: bash
        run: |
          set -euo pipefail
          set +x
          umask 077
          export AWS_WEB_IDENTITY_TOKEN_FILE
          AWS_WEB_IDENTITY_TOKEN_FILE=$(mktemp)
          trap 'rm -f "$AWS_WEB_IDENTITY_TOKEN_FILE" result' EXIT
          curl -fsS -H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
            "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=sts.amazonaws.com" |
            jq -erj '.value' > "$AWS_WEB_IDENTITY_TOKEN_FILE"
          aws sts get-caller-identity --query Arn --output text
          aws s3api get-object --bucket "$BUCKET" --key T1/R7 result >/dev/null
          grep -qx fixture result
```

### 10. Narrow a session

```bash
with_role lab-author
expect_denied with_role lab-author --policy file://ceiling.json
test -s issuance.ok
with_role lab-author --policy file://read.json
```

In all three calls verify role issuance separately from the read. In the middle case the session policy admits ListBucket while the role permits GetObject. Wait for a 900-second fixture session to expire in an isolated test client with refresh disabled. GetCallerIdentity with that original set should report an expired token. Stop on a different ARN because a credential provider may have refreshed the session. [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html)

### 11. Issue governed session tags

Add an explicit `sts:TagSession` authorization for the lab author's exact caller role in its approved caller policy and have the operator permit only Tenant T1. Keep this authorization until exercise 14 completes.

```bash
jq --arg actor "$LOCAL" '.Statement += [{
  "Effect":"Allow","Principal":{"AWS":$actor},"Action":"sts:TagSession",
  "Condition":{"StringEquals":{"aws:RequestTag/Tenant":"T1"},
               "ForAllValues:StringEquals":{"aws:TagKeys":["Tenant"]}}
}]' trust.json > tags.json
admin iam update-assume-role-policy --role-name "$lab" --policy-document file://tags.json
with_role lab-author --tags Key=Tenant,Value=T1
expect_denied aws --profile lab-author sts assume-role --role-arn "$role" --role-session-name negative --tags Key=Tenant,Value=T2 --query AssumedRoleUser.Arn
```

The second call should fail before credentials return. Verify the first session tag at issuance in CloudTrail. A role's own tag list shows persistent role metadata and cannot establish which temporary tags the caller supplied. [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html) [CLI update-assume-role-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/update-assume-role-policy.html) [Logging IAM and AWS STS API calls with AWS CloudTrail](https://docs.aws.amazon.com/IAM/latest/UserGuide/cloudtrail-integration.html)

### 12. Use a resource policy

Temporarily remove the role identity grant and prove the baseline fails. Do this before adding the bucket policy. AWS may need time to propagate both changes. Step 14 assumes this grant has been removed.

```bash
admin iam detach-role-policy --role-name "$lab" --policy-arn "$policy"
expect_denied with_role lab-author
test -s issuance.ok
jq --arg arn "$role" '.Statement[0].Principal={"AWS":$arn}' read.json > bucket.json
admin s3api put-bucket-policy --bucket "$bucket" --policy file://bucket.json
with_role lab-author
admin s3api delete-bucket-policy --bucket "$bucket"
expect_denied with_role lab-author
test -s issuance.ok
```

A successful read now depends on an exact same-account role grant. If S3 rejects the principal during creation, check the live role ARN and propagation. Preserve Block Public Access. A bucket policy PUT replaces the document, so this procedure requires the newly created bucket. [CLI put-bucket-policy](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-bucket-policy.html) [Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) [Blocking public access to your Amazon S3 storage](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)

### 13. Attach a narrow SCP in an isolated member

Use a separate organization operator with policy management scoped to the test account. Require an existing disposable member B, enabled SCPs, an independently tested management recovery route and a baseline that allows this lab. Skip this live step on any shared OU. Restore the identity policy before the test. [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) [CLI create-policy](https://docs.aws.amazon.com/cli/latest/reference/organizations/create-policy.html) [CLI attach-policy](https://docs.aws.amazon.com/cli/latest/reference/organizations/attach-policy.html)

```bash
admin iam attach-role-policy --role-name "$lab" --policy-arn "$policy"
with_role lab-author
jq '.Statement = [.Statement[1]]' stop.json > org.json
orgctl() { aws --profile lab-org organizations "$@"; }
guard=$(orgctl create-policy --type SERVICE_CONTROL_POLICY --name "$lab" \
  --description "Block one synthetic read" --content file://org.json --query Policy.PolicySummary.Id --output text)
orgctl attach-policy --policy-id "$guard" --target-id "$B"
```

Record the guard ID with the operator first. Run `expect_denied with_role lab-author` in the learner shell after propagation. Confirm issuance succeeds and only the chosen read is blocked by this change. If the test shell fails, the operator still owns cleanup. In a separate operator shell run the equivalent of the next two commands with the recorded identifiers. Verify the original read again. [CLI detach-policy](https://docs.aws.amazon.com/cli/latest/reference/organizations/detach-policy.html) [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html)

```bash
orgctl detach-policy --policy-id "$guard" --target-id "$B"
orgctl delete-policy --policy-id "$guard"
with_role lab-author
```

### 14. Compare tag authority to the resource

Use a fresh bucket policy confined to one role. Tag the fixture through the operator, then vary one trusted fact. No other identity read grant should apply to the role during this test. [Bucket policy examples using condition keys](https://docs.aws.amazon.com/AmazonS3/latest/userguide/amazon-s3-policy-keys.html) [IAM tutorial: Define permissions to access AWS resources…](https://docs.aws.amazon.com/IAM/latest/UserGuide/tutorial_attribute-based-access-control.html)

```bash
admin iam detach-role-policy --role-name "$lab" --policy-arn "$policy"
tag_object() {
  admin s3api put-object-tagging --bucket "$bucket" --key T1/R7 \
    --tagging "TagSet=[{Key=Tenant,Value=$1}]"
}
tag_object T1
jq '.Statement[0].Condition={"StringEquals":{
 "s3:ExistingObjectTag/Tenant":"${aws:PrincipalTag/Tenant}"
}}' bucket.json > abac.json
admin s3api put-bucket-policy --bucket "$bucket" --policy file://abac.json
with_role lab-author --tags Key=Tenant,Value=T1
expect_denied with_role lab-author
test -s issuance.ok
tag_object T2
expect_denied with_role lab-author --tags Key=Tenant,Value=T1
test -s issuance.ok
tag_object T1
admin s3api delete-bucket-policy --bucket "$bucket"
admin iam attach-role-policy --role-name "$lab" --policy-arn "$policy"
```

Expect the missing tag case to fail unless the role already has a Tenant tag. Inspect role tags, attached policies and the exact key before changing the condition. Never give the runtime role permission to rewrite this decisive label. [CLI list-role-tags](https://docs.aws.amazon.com/cli/latest/reference/iam/list-role-tags.html) [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html)

### 15. Follow issuance into CloudTrail

```bash
audit cloudtrail lookup-events --region us-east-1 \
  --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRole \
  --max-results 20 --query 'Events[].{Time:EventTime,ID:EventId,Actor:Username}'
```

Find the test time and session name in restricted event detail. Compare the role ARN and target account. For the GetObject calls use a trail or event data store with matching S3 object data selectors configured **before** the reads. Ask the evidence operator to filter by bucket, key, time and session issuer. Expect a successful data event for a known success. Event history alone cannot show that read. [CLI lookup-events](https://docs.aws.amazon.com/cli/latest/reference/cloudtrail/lookup-events.html) [Working with CloudTrail event history](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/view-cloudtrail-events.html) [Amazon S3 CloudTrail events](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html)

### 16. Simulate the group-attached grant

```bash
user=$(admin iam get-user --user-name "$lab" --query User.Arn --output text)
audit iam simulate-principal-policy --policy-source-arn "$user" \
  --action-names s3:GetObject s3:DeleteObject --resource-arns "$obj" \
  --query 'EvaluationResults[].[EvalActionName,EvalDecision]'
```

Expect read allowed and deletion implicitly denied under the stipulated group-only fixture and full-access organization baseline. Compare with step 4's explicit deny. Inspect missing context and simulator limitations if a boundary or organization condition is involved. Avoid issuing a real user credential for this test. [SimulatePrincipalPolicy](https://docs.aws.amazon.com/IAM/latest/APIReference/API_SimulatePrincipalPolicy.html) [IAM policy testing with the IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html)

### 17. Inspect Access Analyzer

```bash
audit accessanalyzer validate-policy --policy-type IDENTITY_POLICY \
  --policy-document file://read.json --query 'findings[].[findingType,issueCode]'
audit accessanalyzer list-analyzers --query 'analyzers[].[type,status,arn]'
```

Compare validation findings with step 3. For an existing active external analyzer in the bucket Region use `aws --profile lab-evidence accessanalyzer list-findings-v2 --analyzer-arn ARN`. Inspect the analysis boundary, supported type, status and last analysis. A named local role should introduce no external principal through the tested bucket statement. An absent analyzer means validation is the only evidence for this step. Avoid introducing a public grant just to produce a finding. [CLI validate-policy](https://docs.aws.amazon.com/cli/latest/reference/accessanalyzer/validate-policy.html) [CLI list-findings-v2](https://docs.aws.amazon.com/cli/latest/reference/accessanalyzer/list-findings-v2.html) [Getting started with AWS Identity and Access Management…](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-getting-started.html)

### 18. Inspect a workload and retire the fixtures

On a disposable EC2 instance with a preapproved instance profile, IMDSv2 required, current CLI and no saved credentials or user profiles, ask the owning operator to open a restricted shell. Run `aws configure list` and `aws sts get-caller-identity --query Arn`. Expect the credential provider for the instance role and an assumed-role ARN. From the operator profile inspect `aws iam get-instance-profile --instance-profile-name NAME --query 'InstanceProfile.Roles[].Arn'`. Match that role with the issuer. From a separate fixture instance with no profile and the same empty environment expect credential resolution to fail. Avoid printing metadata credentials. Terminate both lab instances through the provisioning mechanism. [IAM roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html) [Use the Instance Metadata Service to access instance…](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html) [CLI get-caller-identity](https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html)

**Cleanup after any stopping point.** Record IDs as you create them. Start with any still-attached lab guard. Stop automated refresh and remove external test assignments, workflows, source grants and the temporary tag admission. Revoke or wait out issued test sessions. Use inventory reads before each removal if interrupted. The following assumes the normal final state, both roles and no preexisting objects. Remove only the exact test items. Preserve the evidence before deleting the private working directory. [CLI delete-role](https://docs.aws.amazon.com/cli/latest/reference/iam/delete-role.html) [CLI delete-policy](https://docs.aws.amazon.com/cli/latest/reference/iam/delete-policy.html) [Remove or deactivate an IAM user](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_users_remove.html) [CLI detach-policy](https://docs.aws.amazon.com/cli/latest/reference/organizations/detach-policy.html)

```bash
for name in "$lab-web" "$lab"; do
  admin iam detach-role-policy --role-name "$name" --policy-arn "$policy"
  admin iam delete-role --role-name "$name"
done
admin iam detach-group-policy --group-name "$lab" --policy-arn "$policy"
admin iam remove-user-from-group --user-name "$lab" --group-name "$lab"
admin iam delete-group --group-name "$lab"
admin iam delete-user --user-name "$lab"
admin iam delete-policy --policy-arn "$policy"
admin iam delete-policy --policy-arn "$boundary"
admin s3api delete-object --bucket "$bucket" --key T1/R7
admin s3api delete-object --bucket "$bucket" --key T2/R7
admin s3api delete-bucket --bucket "$bucket"
```

If the boundary remains attached, remove it before deleting the role. If the web test was omitted skip that loop item. Delete an OIDC provider only if the operator created it exclusively for this exercise and confirmed no other dependency. Verify empty name-filtered role, policy and bucket inventories. Remove fixture files from the private directory. Keep account audit records.

## 13.28 Build and run a miniature provider

Run from the repository root on Node 26 with native erasable TypeScript support and permission to bind an ephemeral IPv4 loopback port. No package install, cloud identity or environment credential is needed. Inspect [sign.ts](../../../playground/iam/aws/sign.ts), [policy.ts](../../../playground/iam/aws/policy.ts), [service.ts](../../../playground/iam/aws/service.ts) and [demo.ts](../../../playground/iam/aws/demo.ts). The application meets a local SDK through a single signed records endpoint. The control plane runs as trusted in-process calls. A fixed clock makes expiry deterministic. [Modules: TypeScript  Node.js v26.15.1 Documentation](https://nodejs.org/api/typescript.html) [Crypto  Node.js v26.15.1 Documentation](https://nodejs.org/api/crypto.html)

For the TypeScript fragments place the following imports and the nine stage snippets, in order, in a scratch `walk.ts` beside the sample. Run `node playground/iam/aws/walk.ts`. Expect a silent exit. The examples share a Lab and use the adapter contract from that directory. Compare with demo.ts, which has independent fixtures for mutations and HTTP.

```ts
import { Lab, A, B, read, record, reader, rule, timestamp, request } from './service.ts'
import {sign} from './sign.ts'
import {decide} from './policy.ts'
import assert from 'node:assert/strict'
```

```bash
node playground/iam/aws/sign.ts
node playground/iam/aws/demo.ts
```

The first program checks the AWS S3 published example and prints the resulting digest. The second prints nine numbered success lines, closing the listener after stage 5. An assertion error names the violated fixture. Run in a clean process for each edit. The source code uses only generated secrets and a public example key. Do not substitute your own AWS credentials. [Signature Calculations for the Authorization Header:…](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html)

### Stage 1. Establish membership before accepting a request

Tables organizations, organizational_units and accounts supply a namespace. Principals, users, groups, group_memberships and roles establish its inhabitants. In the Lab constructor create one organization with work and production units, A and B, then the user, group and target role. Resolve membership in the caller account. Expose the CreateUser, CreateGroup, AddUserToGroup, CreateRole and GetRole contracts from section 13.24 through a trusted adapter.

```ts
const lab = new Lab()
const ben = lab.add('ben', A, 'user')
lab.join('legal', 'ben')
assert.equal(lab.policies('ben').length, 1)
assert.equal(ben.account, A)
```

**Unit.** Attempt to register Ada twice. Expect rejection. **Integration.** Ada inherits only the group's assumption policy. **Security.** Supply the B role as a group member and try an unknown account. Both operations fail. In SQL run the membership foreign key fixture and the deleted-name replacement check. The in-memory model uses fixed fixture IDs and one group created at bootstrap.

### Stage 2. Compile before activating

Use policies, policy_versions, policy_attachments and permissions_boundaries. Map CreatePolicy to compile followed by immutable append. Map SimulateCustomPolicy to a decision with no effect. Parse bounded JSON, check keys and duplicates, normalize statements and compile selectors. The local matcher supports exact actions or `records:*`, concrete local ARNs, `*` or one final resource star, one exact local principal in a resource or trust policy, and StringEquals on three string facts. The compiler uses a fixed revision profile.

```ts
const allow = rule(read, record)
const denyAll = rule('records:*','*','Deny')
const q = { principal: reader, action: read, resource: record, facts: new Map<string,string>() }
assert.equal(decide(q, [allow,denyAll], [], [], false).reason, 'explicit')
```

**Unit.** Swap statement order and case of action. Expect an unchanged veto. **Integration.** Read the trace and identify the policy group, document and statement that matched. **Security.** Duplicate Effect, unknown operator, wrong resource case and missing tenant respectively fail compilation or fail to grant. Preserve separate raw bytes in a network adapter. Receiving already parsed JSON discards duplicate-key evidence. [AWS comparison cases](RESEARCH.md)

### Stage 3. Authenticate the exact operation

Connect credentials, access_keys, users and mfa_devices. Treat enroll as a trusted test adapter for GetSessionToken. It accepts an injected assurance check, generates high-entropy key material and binds an opaque token to a credential record. The provider permits one fixed host, Region, service and GET path grammar. It reconstructs the signed request, checks expiry, token, date, empty body and digest and compares the expected Authorization value. Only the fixture has the secret in application memory. [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/create-signed-request.html) [Manage access keys for IAM users](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html)

```ts
const credential = lab.enroll('ada', () => true)
const message = sign(request(timestamp(lab.now), 'R7'), credential)
const outcome = lab.handle('GET',message.target,message.headers)
assert.equal(outcome.status, 403)
```

**Unit.** A false MFA result prevents enrollment. **Integration.** A valid signed request by Ada authenticates and fails the record check. **Security.** Change the key secret, session token, path or clock. Expect 401. This fixed verifier accepts a narrow clock window and a repeatable read. Implement a one-time, intent-bound challenge for real MFA and independent mutation deduplication before adding writes. The fixture omits password storage and permanent key enrollment.

### Stage 4. Exchange a verified caller for a temporary role

Use roles, trust_policies, role_sessions, session_tags and session_policies. After verification, call AssumeRole with the server's resolved session handle, approve both the source and trust, check duration and issue a new credential. Scope references narrow subsequent reads. Inspect the copied actor and trusted T1 attribute independently of role ID.

```ts
const narrow = lab.assumeRole(credential.id, [rule('records:Write', record)])
const current = lab.current(narrow.id)
assert.equal(current.actor, 'ada')
assert.equal(lab.simulate(current, record, read).allow, false)
```

**Unit.** At exact expiry the session fails. **Integration.** With unrestricted session scope Reader receives synthetic R7. **Security.** Clear trust and issuance fails while an existing session remains usable under still-valid read policy. The fixture enforces both admission paths, including same-account issuance. It fixes Tenant at creation and cannot consume arbitrary session tags. The adapter must never accept a raw key ID as sufficient proof on the wire.

The fixture fixes the original tenant from trusted enrollment. Exercise its fourth parameter with the positive and negative controls below. For a second check change the trust to admit only a service while an older operator session is still active. A later role exchange should fail.

```ts
assert.equal(lab.current(lab.assumeRole(credential.id, [], 5000, 'T1').id).tenant, 'T1')
assert.throws(() => lab.assumeRole(credential.id, [], 5000, 'T2'))
```

### Stage 5. Bind a decision to HTTP

Resolve method and target inside the provider. Let the signed records GET reach EvaluateAccess, then check the object in the same synchronous turn. Bind SetDefaultPolicyVersion to a revision change and outbox notification. Here `compiled` caches discovered policies at one revision, and `changes` represents the in-process outbox. An epoch change makes old cache keys unreachable. The demonstration has one clock and one process.

```ts
lab.principals.get(reader)!.policies.push(denyAll)
lab.changed()
for (const revision of lab.changes) lab.consume(revision)
```

**Unit.** Assert a change advances the cache namespace. **Integration.** The real loopback GET returns 200, then 403, then 200 after restoration. **Security.** Replay invalidations in reverse. A stale allow must stay unreachable. For fault testing in two processes add the [delivery schedule](../08-revocation/IMPLEMENTATION.md) and force a lost final event. Measure stop time at release. Direct fixture edits stand in for an authorized, atomic mutation.

### Stage 6. Resolve resource ownership independently

Use resources, resource_tags and resource_policies. A production PutResourcePolicy takes the resource ID, expected generation and resource document and requires resource-owner edit permission. Increment generation and publish the event. The provider fixes B as owner and derives the record ARN from a validated route. The simulator checks both paths for a foreign caller.

```ts
const target = lab.objects.get(record)!
target.policy = [rule(read, record, 'Allow', 'ada')]
lab.changed()
```

**Unit.** Parse the local record ARN and reject an extra path segment. **Integration.** Give Ada the matching source grant first. Expect denial until the shown owner grant arrives. **Security.** Replace the owner allow with Deny and require 403. This provider checks account provenance, with no ACL or KMS dependency. If changing the resource kind, supply a new resolver and tests.

### Stage 7. Add governance and delegated control

Use organizational_units, accounts and organization_policies. CreateOrganizationalUnit establishes the path. AttachOrganizationPolicy inserts a limit at work. Only the named delegated administrator can configure this fixture's OU. Walk to the root at evaluation, track visited IDs and require every configured limit to allow.

```ts
lab.govern('security', 'work', rule('records:Write', record))
assert.equal(lab.simulate(lab.current(credential.id), record, read).allow, false)
```

**Unit.** An unassigned administrator fails to attach a guard. **Integration.** The work limit reaches the production descendant. **Security.** Compare a narrower parent with a broad child in the decision tests. The parent still constrains the request. This local ceiling has one document per configured layer and covers all callers. Implement separate AWS SCP and RCP exemptions before compatibility testing.

### Stage 8. Bind a service to a renewable role

Register service_principals, a role trust and short-lived sessions. A host adapter supplies the verified deployment. Authorize the service against that trust, issue a 15-second fixture set and refresh with 3 seconds remaining. A production `POST /v1/workloads/credentials` takes a workload binding ID over an attested channel. It requires `sts:AssumeRole` admission for the bound service and returns only the bound role's session. Enforce a fresh binding at refresh. [IAM roles for service accounts](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html) [Learn how EKS Pod Identity grants pods access to AWS…](https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html)

```ts
lab.add('exporter', B, 'service')
assert.throws(() => lab.workload('exporter', false))
```

**Unit.** Reject missing service trust. **Integration.** Install the service trust in demo.ts and obtain two different access key IDs through rotation. **Security.** At the old deadline only the new read succeeds. A Boolean from test code stands in for host verification. Restrict credential delivery with workload-local access control and a verified workload attestation in a real deployment.

### Stage 9. Explain and review a release

Bind EvaluateAccess to the protected request and SimulatePrincipalPolicy to a side-effect-free path. GetEffectivePermissions supplies only a finite projection. Serialize audit_events from the decision and store receipts separately. In a background worker join credential creation and expiry to authenticated usage records. In the fixture, inspect unused material using the following additional exercise after running stage 9 inside demo.ts. The actor field can aggregate several keys. Extend the local log with a non-secret key ID for per-key last-use reporting.

```ts
const known = new Set(lab.audit.map(event => event.who))
const candidates = [...lab.principals.keys()].filter(id => !known.has(id))
assert(candidates.includes('security'))
```

**Unit.** Verify each event object is frozen. **Integration.** Simulation returns Read and omits Write without appending a data effect. **Security.** Disable a worker credential, retest and expect 401. Check that a known secret never entered audit. The candidate search above only finds missing actor observations in the limited stream. The administration method in the exercise does not log every control change. Frozen entries still live in an editable process array. Use the next integration test to establish stronger custody.

For an observed-use report, issue an extra disposable credential and advance the clock. The query returns IDs of active, unexpired credentials whose last authenticated records use or role exchange precedes a cutoff. An unused credential starts at its issuance time. Calling this function with a future cutoff is an input error. Review the service code to see which operations count as use. A failed signature cannot update this timestamp.

```ts
const dormant = lab.issue('ada', 'ada', [], 5000)
lab.now += 100
assert(lab.unusedBefore(lab.now).includes(dormant.id))
assert.throws(() => lab.unusedBefore(lab.now + 1))
```

### Extend the slice to independent processes

Run the following acceptance schedule against the full adapters. Use PostgreSQL transactions for authority, Redis only to accelerate lookups and a stream for event delivery. Run each container on an internal Compose network, expose only a test provider on loopback, inject database and key-service identities through separate mounted secrets, and isolate the archive destination. The local example runs directly with Node.

1. Move bootstrap and membership into transactions and publish one bundle. On simultaneous add and suspend, require either a rejected add or a subsequent suspension that makes membership unusable. Test both commit orders.
2. Mount the management methods behind the section 13.24 contract. Decode with a bounded duplicate-aware parser and a discriminated schema per operation. Run the retry race and a change under the wrong tenant. Expect one epoch advance and zero cross-tenant grants.
3. Replace the factor fixture with a verified enrollment ceremony, the in-memory key map with secret custody and the test clock with a monitored time source. Compare provider and issuer time, signature fixture, expired proof and rollover. Require matching verdicts on both readers.
4. Give two PDPs the same starting revision. Pause one change consumer, mutate the resource and commit an emergency deny. Send the same signed operation through both. Require a generation retry or denial, then sustained denial before the lease bound. Restart the lagging reader with its old disk cache and repeat.
5. Emit OpenTelemetry spans for request verification, state resolution, evaluation, commit gate and publication. Link via a random decision ID. Restrict labels to bounded values such as service class, result and region. Compare effect IDs with independent evidence after intentionally duplicating one delivery. Expect one externally visible result and a recorded duplicate.
6. Introduce an unsupported condition in a candidate policy. Reject activation, keep the last usable revision and surface a diagnostic including the statement location. Roll forward the compiler only after shadow decisions agree on the approved fixtures.

Use [the validation record](RESEARCH.md) to distinguish CLI estimates, executed fixtures and service-specific gaps. Finish with [ten end-to-end decisions](README.md).
