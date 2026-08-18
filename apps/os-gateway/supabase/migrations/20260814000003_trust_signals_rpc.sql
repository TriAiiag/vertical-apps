CREATE OR REPLACE FUNCTION public.get_collusion_signals(p_farmer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Your actual JOIN logic here (example)
  RETURN jsonb_build_object(
    'signals', 'none',
    'confidence', 1.0
  );
END;
$$;

-- Strip all default execute permissions
REVOKE ALL ON FUNCTION public.get_collusion_signals FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_collusion_signals FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_collusion_signals TO service_role;
