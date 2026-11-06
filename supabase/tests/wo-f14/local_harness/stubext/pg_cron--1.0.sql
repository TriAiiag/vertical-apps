-- pg_cron STUB (SQL-only, test harness for WO-F14).
-- Mirrors the small surface the JayeoneOS migration chain actually uses:
--   cron.schedule(name, schedule, command)  -> bigint jobid
--   cron.schedule(schedule, command)        -> bigint jobid
--   cron.unschedule(name)                   -> boolean
--   cron.unschedule(jobid)                  -> boolean
--   tables cron.job / cron.job_run_details (referenced by later DDL/queries)
-- No daemon, no execution: scheduling semantics are NOT under test here.
CREATE SCHEMA cron;

CREATE TABLE cron.job (
    jobid     BIGINT PRIMARY KEY,
    schedule  TEXT,
    command   TEXT,
    nodename  TEXT DEFAULT 'localhost',
    nodeport  INTEGER DEFAULT 5432,
    database  TEXT,
    username  TEXT,
    active    BOOLEAN DEFAULT TRUE
);

CREATE TABLE cron.job_run_details (
    jobid          BIGINT,
    runid          BIGINT,
    status         TEXT,
    return_message TEXT,
    start_time     TIMESTAMPTZ,
    end_time       TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION cron.schedule(p_name TEXT, p_schedule TEXT, p_command TEXT)
RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v_id BIGINT;
BEGIN
    SELECT COALESCE(MAX(jobid), 0) + 1 INTO v_id FROM cron.job;
    INSERT INTO cron.job (jobid, schedule, command, database, username)
    VALUES (v_id, p_schedule, p_command, current_database(), current_user);
    RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION cron.schedule(p_schedule TEXT, p_command TEXT)
RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v_id BIGINT;
BEGIN
    SELECT COALESCE(MAX(jobid), 0) + 1 INTO v_id FROM cron.job;
    INSERT INTO cron.job (jobid, schedule, command, database, username)
    VALUES (v_id, p_schedule, p_command, current_database(), current_user);
    RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION cron.unschedule(p_name TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM cron.job WHERE command LIKE '%' || p_name || '%';
    RETURN TRUE;
END $$;

CREATE OR REPLACE FUNCTION cron.unschedule(p_jobid BIGINT)
RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM cron.job WHERE jobid = p_jobid;
    RETURN TRUE;
END $$;
