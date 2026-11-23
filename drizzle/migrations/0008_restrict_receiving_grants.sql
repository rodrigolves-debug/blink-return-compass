REVOKE ALL ON public.receiving_scans FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.receiving_scans FROM authenticated;
GRANT SELECT, INSERT ON public.receiving_scans TO authenticated;
GRANT ALL ON public.receiving_scans TO service_role;