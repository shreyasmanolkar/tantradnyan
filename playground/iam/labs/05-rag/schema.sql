CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE documents (
    tenant text NOT NULL,
    id text NOT NULL,
    version bigint NOT NULL,
    matter text NOT NULL,
    PRIMARY KEY (tenant, id, version)
);
CREATE TABLE chunks (
    tenant text NOT NULL,
    document text NOT NULL,
    version bigint NOT NULL,
    ordinal integer NOT NULL,
    body text NOT NULL,
    embedding vector(3) NOT NULL,
    PRIMARY KEY (tenant, document, version, ordinal),
    FOREIGN KEY (tenant, document, version) REFERENCES documents(tenant, id, version)
);
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE chunks FORCE ROW LEVEL SECURITY;
CREATE POLICY chunk_tenant ON chunks
    USING (tenant = current_setting('iam.tenant', true))
    WITH CHECK (tenant = current_setting('iam.tenant', true));
