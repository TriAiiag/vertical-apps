-- Migration: 20261026000000_fix_cron_get_lane_btrim.sql
-- Fix pg_catalog.trim -> pg_catalog.btrim in cron_get_lane to resolve 42883 on SET search_path=''

CREATE OR REPLACE FUNCTION public.cron_get_lane(p_route pg_catalog.text)
RETURNS pg_catalog.int8
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_secret pg_catalog.text;
    v_request_id pg_catalog.int8;
    v_normalized_route pg_catalog.text;
BEGIN
    IF p_route IS NULL THEN
        RAISE EXCEPTION 'cron_get_lane: route parameter cannot be NULL'
            USING ERRCODE = '22023';
    END IF;
    v_normalized_route := pg_catalog.lower(pg_catalog.btrim(p_route));
    IF v_normalized_route !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR pg_catalog.length(v_normalized_route) > 64 THEN
        RAISE EXCEPTION 'cron_get_lane: invalid route format "%". Must be a lowercase alphanumeric-hyphen slug (max 64 chars).'
            , p_route
            USING ERRCODE = '22023';
    END IF;
    IF v_normalized_route NOT IN (
        'payment-expiry','process-refunds','release-escrow','payout',
        'payout-reconciliation','ledger-assert','dlq-monitor',
        'activate-payout-upi','payout-digest',
        'update-prices','simulate-tick','data-retention','dispute-sla',
        'escalate-tickets','followup','media-enforcer','health-check'
    ) THEN
        RAISE EXCEPTION 'cron_get_lane: unauthorized cron route "%". Route not present in allowlist.'
            , v_normalized_route
            USING ERRCODE = '42501';
    END IF;
    SELECT s.value INTO v_secret
    FROM public.app_secrets s
    WHERE s.key = 'cron_secret'
    LIMIT 1;
    IF v_secret IS NULL OR v_secret = '' THEN
        RAISE EXCEPTION 'cron_get_lane: CRON_SECRET is not configured in public.app_secrets'
            USING ERRCODE = '55000';
    END IF;
    v_request_id := net.http_get(
        url := pg_catalog.concat('https://vertical-apps.vercel.app/api/cron/', v_normalized_route),
        headers := pg_catalog.jsonb_build_object(
            'Authorization',
            pg_catalog.concat('Bearer ', v_secret)
        ),
        timeout_milliseconds := 180000
    );
    RETURN v_request_id;
END;
$function$;

DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT pg_catalog.pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'cron_get_lane'
    LOOP
        EXECUTE 'REVOKE ALL ON FUNCTION public.cron_get_lane(' || r.args || ') FROM PUBLIC, anon, authenticated';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.cron_get_lane(' || r.args || ') TO service_role, postgres';
    END LOOP;
END $$;
