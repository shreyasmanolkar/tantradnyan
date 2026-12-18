CREATE TABLE release_request (
    id text PRIMARY KEY,
    tenant text NOT NULL,
    requester_person text NOT NULL,
    action text NOT NULL CHECK (action IN ('copy', 'emergency-session')),
    resource text NOT NULL,
    resource_version bigint NOT NULL,
    destination text NOT NULL,
    policy_revision bigint NOT NULL,
    expires_at timestamptz NOT NULL,
    transcript_digest bytea NOT NULL CHECK (octet_length(transcript_digest) = 32),
    UNIQUE (tenant, id)
);
CREATE TABLE officer_credential (
    tenant text NOT NULL,
    credential text NOT NULL,
    person text NOT NULL,
    public_key bytea NOT NULL,
    active boolean NOT NULL,
    PRIMARY KEY (tenant, credential),
    UNIQUE (tenant, credential, person)
);
CREATE TABLE release_approval (
    request_id text NOT NULL,
    tenant text NOT NULL,
    person text NOT NULL,
    credential text NOT NULL,
    signature bytea NOT NULL,
    PRIMARY KEY (request_id, person),
    FOREIGN KEY (tenant, request_id) REFERENCES release_request(tenant, id),
    FOREIGN KEY (tenant, credential, person)
        REFERENCES officer_credential(tenant, credential, person)
);
CREATE TABLE release_outbox (
    request_id text PRIMARY KEY REFERENCES release_request(id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
