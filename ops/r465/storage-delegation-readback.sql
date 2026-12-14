WITH delegation AS (
    SELECT setting, source
    FROM pg_catalog.pg_settings
    WHERE name = 'supautils.policy_grants'
), configured AS (
    SELECT source, NULLIF(btrim(setting), '')::jsonb AS grants
    FROM delegation
)
SELECT
    session_user = 'postgres' AND current_user = 'postgres' AS replay_identity,
    'supautils' = ANY (
        regexp_split_to_array(
            current_setting('session_preload_libraries'),
            '[[:space:]]*,[[:space:]]*'
        )
    ) AS configured_preload,
    EXISTS (SELECT FROM delegation) AS delegation_setting_registered,
    (SELECT source FROM configured) AS delegation_setting_source,
    (SELECT grants -> 'postgres' ? 'storage.objects' FROM configured)
        AS postgres_storage_objects,
    (SELECT grants -> 'postgres' ? 'storage.buckets' FROM configured)
        AS postgres_storage_buckets;
