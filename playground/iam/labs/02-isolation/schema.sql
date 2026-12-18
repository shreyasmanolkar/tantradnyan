-- Run on a new disposable database as its migration administrator.
CREATE ROLE lab_runtime NOLOGIN NOBYPASSRLS;
CREATE SCHEMA lab;
REVOKE ALL ON SCHEMA lab FROM PUBLIC;
GRANT USAGE ON SCHEMA lab TO lab_runtime;
CREATE TYPE lab.kind AS ENUM ('USER', 'GROUP', 'SERVICE_AGENT', 'EXTERNAL_ORG');

CREATE TABLE lab.tenant (id text PRIMARY KEY);
CREATE TABLE lab.principal (
    id text PRIMARY KEY,
    kind lab.kind NOT NULL
);
CREATE TABLE lab.membership (
    tenant text NOT NULL REFERENCES lab.tenant(id),
    principal text NOT NULL REFERENCES lab.principal(id),
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (tenant, principal)
);
CREATE TABLE lab.compartment (
    tenant text NOT NULL REFERENCES lab.tenant(id),
    id text NOT NULL,
    key_version integer NOT NULL CHECK (key_version > 0),
    PRIMARY KEY (tenant, id)
);
CREATE TABLE lab.blob (
    tenant text NOT NULL,
    id text NOT NULL,
    compartment text NOT NULL,
    owner_principal text NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    key_version integer NOT NULL CHECK (key_version > 0),
    nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
    tag bytea NOT NULL CHECK (octet_length(tag) = 16),
    ciphertext bytea NOT NULL,
    PRIMARY KEY (tenant, id, version),
    UNIQUE (tenant, compartment, key_version, nonce),
    FOREIGN KEY (tenant, compartment) REFERENCES lab.compartment(tenant, id),
    FOREIGN KEY (tenant, owner_principal) REFERENCES lab.membership(tenant, principal)
);

ALTER TABLE lab.blob ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab.blob FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_blob ON lab.blob TO lab_runtime
    USING (tenant = current_setting('iam.tenant', true))
    WITH CHECK (tenant = current_setting('iam.tenant', true));
GRANT SELECT, INSERT, UPDATE ON lab.blob TO lab_runtime;
