CREATE FUNCTION public.caf_awb_details(p_codes text[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF coalesce(array_length(p_codes,1),0) > 2000 THEN RAISE EXCEPTION 'Muitos códigos'; END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (
    SELECT DISTINCT ON (i.value->>'awb') jsonb_build_object(
      'awb', i.value->>'awb', 'caf', i.value->>'caf', 'city', i.value->>'city', 'recipient', i.value->>'recipient',
      'address', i.value->>'address', 'weight', i.value->>'weight', 'description', coalesce(i.value->>'description',''),
      'type', i.value->>'type', 'service', i.value->>'service', 'extra', coalesce(i.value->'extra','[]'::jsonb),
      'trip', t.name, 'trip_created_at', t.created_at,
      'received_at', (SELECT s.scanned_at FROM receiving_scans s WHERE s.carrier='total_express' AND s.code=i.value->>'awb' AND s.archived_at IS NULL ORDER BY s.scanned_at LIMIT 1),
      'received_by', (SELECT s.scanned_by_email FROM receiving_scans s WHERE s.carrier='total_express' AND s.code=i.value->>'awb' AND s.archived_at IS NULL ORDER BY s.scanned_at LIMIT 1)
    ) x
    FROM receiving_caf_trips t CROSS JOIN LATERAL jsonb_array_elements(t.manifest) i
    WHERE i.value->>'awb' = ANY(p_codes)
    ORDER BY i.value->>'awb', t.created_at DESC
  ) q), '[]'::jsonb);
END $$;
REVOKE EXECUTE ON FUNCTION public.caf_awb_details(text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.caf_awb_details(text[]) TO authenticated, service_role;