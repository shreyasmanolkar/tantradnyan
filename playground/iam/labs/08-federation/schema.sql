CREATE TABLE federation_connection (
    tenant text NOT NULL,
    id text NOT NULL,
    issuer text NOT NULL,
    client_id text NOT NULL,
    PRIMARY KEY (tenant, id)
);
CREATE TABLE deal_room (
    tenant text NOT NULL,
    id text NOT NULL,
    PRIMARY KEY (tenant, id)
);
CREATE TABLE sponsored_grant (
    tenant text NOT NULL,
    room text NOT NULL,
    connection text NOT NULL,
    subject text NOT NULL,
    sponsor text NOT NULL,
    expires_at timestamptz NOT NULL,
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (tenant, room, connection, subject),
    FOREIGN KEY (tenant, room) REFERENCES deal_room(tenant, id),
    FOREIGN KEY (tenant, connection) REFERENCES federation_connection(tenant, id)
);
CREATE TABLE login_attempt (
    state_digest bytea PRIMARY KEY,
    tenant text NOT NULL,
    room text NOT NULL,
    connection text NOT NULL,
    browser_digest bytea NOT NULL,
    nonce text NOT NULL,
    verifier_ciphertext bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    FOREIGN KEY (tenant, room) REFERENCES deal_room(tenant, id),
    FOREIGN KEY (tenant, connection) REFERENCES federation_connection(tenant, id)
);
