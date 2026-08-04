DO $$$ DECLARE cols text; BEGIN SELECT string_agg(column_name, ', ') INTO cols FROM information_schema.columns WHERE table_name = 'customers'; RAISE EXCEPTION 'COLUMNS: %', cols; END $$$;
