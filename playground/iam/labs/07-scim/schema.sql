CREATE TABLE provisioned_user (
    tenant text NOT NULL,
    id text NOT NULL,
    connector text NOT NULL,
    external_id text NOT NULL,
    version bigint NOT NULL DEFAULT 1,
    epoch bigint NOT NULL DEFAULT 1,
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (tenant, id),
    UNIQUE (tenant, connector, external_id)
);
CREATE TABLE provisioned_group (
    tenant text NOT NULL,
    id text NOT NULL,
    version bigint NOT NULL DEFAULT 1,
    PRIMARY KEY (tenant, id)
);
CREATE TABLE group_member (
    tenant text NOT NULL,
    group_id text NOT NULL,
    user_id text NOT NULL,
    PRIMARY KEY (tenant, group_id, user_id),
    FOREIGN KEY (tenant, group_id) REFERENCES provisioned_group(tenant, id),
    FOREIGN KEY (tenant, user_id) REFERENCES provisioned_user(tenant, id)
);
CREATE TABLE revoke_outbox (
    tenant text NOT NULL,
    user_id text NOT NULL,
    epoch bigint NOT NULL,
    committed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    published_at timestamptz,
    PRIMARY KEY (tenant, user_id, epoch),
    FOREIGN KEY (tenant, user_id) REFERENCES provisioned_user(tenant, id)
);
