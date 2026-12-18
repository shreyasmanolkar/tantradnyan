CREATE TABLE delegated_task (
    tenant text NOT NULL,
    id text NOT NULL,
    subject text NOT NULL,
    actor text NOT NULL,
    expires_at timestamptz NOT NULL,
    cancelled boolean NOT NULL DEFAULT false,
    PRIMARY KEY (tenant, id)
);
CREATE TABLE delegated_operation (
    tenant text NOT NULL,
    task text NOT NULL,
    item bigint NOT NULL,
    action text NOT NULL,
    record text NOT NULL,
    destination text NOT NULL,
    PRIMARY KEY (tenant, task, item),
    FOREIGN KEY (tenant, task) REFERENCES delegated_task(tenant, id)
);
CREATE TABLE effect_receipt (
    tenant text NOT NULL,
    task text NOT NULL,
    item bigint NOT NULL,
    grant_epoch bigint NOT NULL,
    PRIMARY KEY (tenant, task, item),
    FOREIGN KEY (tenant, task, item) REFERENCES delegated_operation(tenant, task, item)
);
