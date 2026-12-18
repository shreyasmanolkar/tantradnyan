-- Invoke as bootstrap administrator after schema.sql in a disposable database.
INSERT INTO lab.tenant VALUES ('T1'), ('T2');
INSERT INTO lab.principal VALUES ('ada', 'USER'), ('worker', 'SERVICE_AGENT');
INSERT INTO lab.membership VALUES ('T1', 'ada'), ('T2', 'worker');
INSERT INTO lab.compartment VALUES ('T1', 'C', 1), ('T2', 'C', 1);
INSERT INTO lab.blob
SELECT tenant, 'R7', 'C', principal, 1, 1, decode(repeat('00', 12), 'hex'),
       decode(repeat('00', 16), 'hex'), decode('01','hex')
FROM lab.membership;

SET ROLE lab_runtime;
BEGIN;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM lab.blob) THEN RAISE EXCEPTION 'missing context leaked rows'; END IF;
END;
$$;
SET LOCAL iam.tenant = 'T1';
DO $$
BEGIN
    IF (SELECT array_agg(tenant) FROM lab.blob) IS DISTINCT FROM ARRAY['T1'] THEN
        RAISE EXCEPTION 'wrong row visibility';
    END IF;
    BEGIN
        INSERT INTO lab.blob
        VALUES ('T2', 'R8', 'C', 'worker', 1, 1, decode(repeat('11', 12), 'hex'),
                decode(repeat('00', 16), 'hex'), decode('01','hex'));
        RAISE EXCEPTION 'cross-tenant insert permitted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;
ROLLBACK;
BEGIN;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM lab.blob) THEN RAISE EXCEPTION 'connection context leaked'; END IF;
END;
$$;
ROLLBACK;
RESET ROLE;
