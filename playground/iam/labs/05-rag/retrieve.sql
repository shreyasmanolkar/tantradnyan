-- Bind $1 as verified tenant, $2/$3 as paired authorized IDs/versions,
-- $4 as query vector, and $5 as bounded result limit.
WITH eligible AS MATERIALIZED (
    SELECT chunks.tenant, chunks.document, chunks.version, chunks.ordinal, chunks.embedding
    FROM chunks
    JOIN unnest($2::text[], $3::bigint[]) AS scope(id, version)
        ON chunks.document = scope.id AND chunks.version = scope.version
    WHERE chunks.tenant = $1
)
SELECT tenant, document, version, ordinal
FROM eligible
ORDER BY embedding <-> $4::vector, document, version, ordinal
LIMIT $5;
