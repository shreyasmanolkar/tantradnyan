-- Reference migration for a fresh PostgreSQL database. The organization is the tenant.
begin;
create table organizations (
  org uuid primary key,
  name text not null unique,
  epoch bigint not null default 1 check (epoch > 0)
);
create table organizational_units (
  org uuid references organizations,
  ou uuid,
  parent uuid,
  name text not null,
  primary key(org,ou),
  foreign key(org,parent) references organizational_units,
  unique nulls not distinct (org,parent,name),
  check (parent <> ou)
);
create unique index one_root on organizational_units(org) where parent is null;
create table accounts (
  org uuid not null,
  account text primary key check (account ~ '^[0-9]{12}$'),
  ou uuid not null,
  state text not null check (state in ('pending','active','suspended','closed')),
  epoch bigint not null default 1,
  unique(org,account),
  foreign key(org,ou) references organizational_units
);
create index account_path on accounts(org,ou);
create table principals (
  account text references accounts,
  pid uuid,
  kind text not null check(kind in ('user','group','role','service','federated')),
  name text not null,
  generation bigint not null default 1,
  deleted_at timestamptz,
  primary key(account,pid),
  unique(account,pid,kind)
);
create unique index live_name on principals(account,kind,lower(name)) where deleted_at is null;
create table users (
  account text, pid uuid, kind text generated always as ('user'::text) stored,
  primary key(account,pid), foreign key(account,pid,kind) references principals(account,pid,kind)
);
create table groups (
  account text, pid uuid, kind text generated always as ('group'::text) stored,
  primary key(account,pid), foreign key(account,pid,kind) references principals(account,pid,kind)
);
create table roles (
  account text, pid uuid, kind text generated always as ('role'::text) stored,
  max_seconds int not null check(max_seconds between 900 and 43200),
  primary key(account,pid), foreign key(account,pid,kind) references principals(account,pid,kind)
);
create table service_principals (
  account text, pid uuid, kind text generated always as ('service'::text) stored,
  service text not null, unique(account,service),
  primary key(account,pid), foreign key(account,pid,kind) references principals(account,pid,kind)
);
create table federated_identities (
  account text, pid uuid, kind text generated always as ('federated'::text) stored,
  issuer text not null, subject text not null,
  unique(account,issuer,subject),
  primary key(account,pid), foreign key(account,pid,kind) references principals(account,pid,kind)
);
create table group_memberships (
  account text, gid uuid, uid uuid,
  primary key(account,gid,uid),
  foreign key(account,gid) references groups,
  foreign key(account,uid) references users
);
create index user_groups on group_memberships(account,uid);
create table principal_tags (
  account text, pid uuid, tag text, value text not null, issuer text not null,
  primary key(account,pid,tag), foreign key(account,pid) references principals
);

create table policies (
  account text references accounts, policy uuid, name text not null,
  kind text not null check(kind in ('identity','trust','boundary','resource','session','org')),
  active int not null, retired_at timestamptz,
  primary key(account,policy), unique(account,name)
);
create table policy_versions (
  account text, policy uuid, revision int check(revision>0),
  original text not null, compiled jsonb not null, compiler text not null,
  primary key(account,policy,revision), foreign key(account,policy) references policies
);
alter table policies add foreign key(account,policy,active)
  references policy_versions deferrable initially deferred;
create table policy_attachments (
  account text, pid uuid, policy uuid,
  primary key(account,pid,policy),
  foreign key(account,pid) references principals, foreign key(account,policy) references policies
);
create index policy_targets on policy_attachments(account,policy);
create table permissions_boundaries (
  account text, pid uuid, policy uuid not null,
  primary key(account,pid),
  foreign key(account,pid) references principals, foreign key(account,policy) references policies
);
create table trust_policies (
  account text, role_id uuid, policy uuid not null,
  primary key(account,role_id),
  foreign key(account,role_id) references roles, foreign key(account,policy) references policies
);
create table organization_policies (
  org uuid, authority text, policy uuid, binding uuid,
  target_ou uuid, target_account text, family text not null check(family in ('SCP','RCP')),
  primary key(org,binding),
  foreign key(org,authority) references accounts(org,account),
  foreign key(authority,policy) references policies,
  foreign key(org,target_ou) references organizational_units,
  foreign key(org,target_account) references accounts(org,account),
  check(num_nonnulls(target_ou,target_account)=1),
  unique nulls not distinct(org,authority,policy,target_ou,target_account)
);
create table account_assignments (
  org uuid, account text, issuer text, subject text, role_id uuid,
  approved_until timestamptz not null,
  primary key(org,account,issuer,subject,role_id),
  foreign key(org,account) references accounts(org,account),
  foreign key(account,role_id) references roles
);

create table role_sessions (
  account text, sid uuid, role_id uuid not null,
  caller_account text not null, caller uuid not null,
  parent_account text, parent_sid uuid, source_identity text not null,
  issued timestamptz not null, expires timestamptz not null, revoked_at timestamptz,
  primary key(account,sid), unique(account,sid,role_id),
  foreign key(account,role_id) references roles,
  foreign key(caller_account,caller) references principals,
  foreign key(parent_account,parent_sid,caller) references role_sessions(account,sid,role_id),
  check ((parent_account is null and parent_sid is null) or
         (parent_account is not null and parent_account=caller_account and parent_sid is not null)),
  check(expires > issued)
);
create index active_role on role_sessions(account,role_id,issued) where revoked_at is null;
create index children on role_sessions(parent_account,parent_sid);
create table session_policies (
  account text, sid uuid, policy uuid, revision int not null,
  primary key(account,sid,policy),
  foreign key(account,sid) references role_sessions,
  foreign key(account,policy,revision) references policy_versions
);
create table session_tags (
  account text, sid uuid, tag text, value text not null, issuer text not null,
  transitive boolean not null,
  primary key(account,sid,tag), foreign key(account,sid) references role_sessions
);
create table credentials (
  account text, credential uuid, pid uuid not null, sid uuid,
  kind text not null check(kind in ('password','key','session')),
  created_at timestamptz not null, expires timestamptz, disabled_at timestamptz,
  verifier_ref text not null, primary key(account,credential),
  unique(account,credential,kind),
  foreign key(account,pid) references principals,
  foreign key(account,sid,pid) references role_sessions(account,sid,role_id),
  check((kind='session')=(sid is not null)),
  check(kind<>'session' or expires is not null),
  check(expires is null or expires>created_at)
);
create index credentials_for_actor on credentials(account,pid) where disabled_at is null;
create table access_keys (
  account text, credential uuid, kind text not null check(kind in ('key','session')),
  key_id text not null unique, last_used timestamptz,
  primary key(account,credential),
  foreign key(account,credential,kind) references credentials(account,credential,kind)
);
create table mfa_devices (
  account text, device uuid, uid uuid not null, factor_type text not null,
  binding_ref text not null unique, revoked_at timestamptz,
  primary key(account,device), foreign key(account,uid) references users
);

create table resources (
  account text references accounts, rid uuid, arn text not null,
  generation bigint not null, retired_at timestamptz,
  primary key(account,rid)
);
create unique index active_arn on resources(arn) where retired_at is null;
create table resource_policies (
  account text, rid uuid, policy uuid,
  primary key(account,rid,policy),
  foreign key(account,rid) references resources, foreign key(account,policy) references policies
);
create table resource_tags (
  account text, rid uuid, tag text, value text not null, issuer text not null,
  primary key(account,rid,tag), foreign key(account,rid) references resources
);
create table outbox (
  account text references accounts, epoch bigint, change_id uuid unique not null,
  payload jsonb not null, delivered_at timestamptz,
  primary key(account,epoch)
);
create index delivery on outbox(account,epoch) where delivered_at is null;
create table retries (
  account text references accounts, actor uuid, operation text, request_id uuid,
  request_hash bytea not null, result_ref text not null, expires timestamptz not null,
  primary key(account,actor,operation,request_id)
);
create table audit_events (
  account text references accounts, happened timestamptz, event_id uuid,
  request_id uuid not null, actor_ref text not null, operation text not null,
  verdict text not null, evidence jsonb not null,
  primary key(account,happened,event_id)
) partition by range(happened);
create table audit_default partition of audit_events default;
create index audit_lookup on audit_events(account,request_id,happened);
revoke update,delete,truncate on audit_events,audit_default,policy_versions from public;
commit;
