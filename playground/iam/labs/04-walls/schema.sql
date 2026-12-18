CREATE TABLE scope_node (
    tenant text NOT NULL,
    id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('organization','client','matter','space','folder','document')),
    parent_id text,
    inherits boolean NOT NULL DEFAULT true,
    PRIMARY KEY (tenant, id),
    FOREIGN KEY (tenant, parent_id) REFERENCES scope_node(tenant, id),
    CHECK ((kind = 'organization') = (parent_id IS NULL))
);
CREATE TABLE matter_conflict (
    tenant text NOT NULL,
    matter_id text NOT NULL,
    principal_id text NOT NULL,
    PRIMARY KEY (tenant, matter_id, principal_id),
    FOREIGN KEY (tenant, matter_id) REFERENCES scope_node(tenant, id)
);
CREATE TABLE node_grant (
    tenant text NOT NULL,
    node_id text NOT NULL,
    principal_id text NOT NULL,
    PRIMARY KEY (tenant, node_id, principal_id),
    FOREIGN KEY (tenant, node_id) REFERENCES scope_node(tenant, id)
);
CREATE TABLE authority_revision (
    tenant text PRIMARY KEY,
    current_revision bigint NOT NULL CHECK (current_revision > 0)
);
