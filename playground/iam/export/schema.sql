CREATE TABLE principal (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('human', 'workload')),
    person_id TEXT,
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    CHECK ((kind = 'human' AND person_id IS NOT NULL)
        OR (kind = 'workload' AND person_id IS NULL))
);

CREATE TABLE membership (
    tenant TEXT NOT NULL,
    principal_id TEXT NOT NULL REFERENCES principal(id),
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    PRIMARY KEY (tenant, principal_id)
);

CREATE TABLE entitlement (
    tenant TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    action TEXT NOT NULL,
    PRIMARY KEY (tenant, principal_id, action),
    FOREIGN KEY (tenant, principal_id) REFERENCES membership(tenant, principal_id)
);

CREATE TABLE record (
    tenant TEXT NOT NULL,
    id TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    PRIMARY KEY (tenant, id)
);

CREATE TABLE approval (
    tenant TEXT NOT NULL,
    id TEXT NOT NULL,
    record_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    subject TEXT NOT NULL,
    actor TEXT NOT NULL,
    approver TEXT NOT NULL,
    destination TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (tenant, id),
    FOREIGN KEY (tenant, record_id) REFERENCES record(tenant, id),
    FOREIGN KEY (tenant, subject) REFERENCES membership(tenant, principal_id),
    FOREIGN KEY (tenant, actor) REFERENCES membership(tenant, principal_id),
    FOREIGN KEY (tenant, approver) REFERENCES membership(tenant, principal_id)
);

CREATE TABLE job (
    id INTEGER PRIMARY KEY,
    tenant TEXT NOT NULL,
    approval_id TEXT NOT NULL,
    actor TEXT NOT NULL,
    request_key TEXT NOT NULL,
    UNIQUE (tenant, approval_id),
    UNIQUE (tenant, actor, request_key),
    FOREIGN KEY (tenant, approval_id) REFERENCES approval(tenant, id),
    FOREIGN KEY (tenant, actor) REFERENCES membership(tenant, principal_id)
);

CREATE TABLE outbox (
    job_id INTEGER PRIMARY KEY REFERENCES job(id),
    event TEXT NOT NULL CHECK (event = 'export.accepted')
);
