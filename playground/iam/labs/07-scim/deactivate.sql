-- Run with verified tenant, resource ID, and expected version parameters.
-- A zero-row result requires a scoped lookup to distinguish absent, stale,
-- and already inactive resources under the connector's disclosure policy.
WITH changed AS (
    UPDATE provisioned_user
       SET active = false, version = version + 1, epoch = epoch + 1
     WHERE tenant = $1 AND id = $2 AND version = $3 AND active = true
    RETURNING tenant, id, epoch, version
), queued AS (
    INSERT INTO revoke_outbox (tenant, user_id, epoch)
    SELECT tenant, id, epoch FROM changed
    RETURNING tenant, user_id, epoch
)
SELECT changed.version, queued.epoch
FROM changed
JOIN queued ON (changed.tenant, changed.id, changed.epoch) =
               (queued.tenant, queued.user_id, queued.epoch);
