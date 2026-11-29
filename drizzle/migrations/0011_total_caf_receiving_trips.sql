CREATE TABLE public.receiving_caf_trips (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='array'), sources jsonb NOT NULL, originals jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL DEFAULT auth.uid(), finalized_at timestamptz, finalized_by uuid
);
GRANT SELECT ON public.receiving_caf_trips TO authenticated;
GRANT ALL ON public.receiving_caf_trips TO service_role;
ALTER TABLE public.receiving_caf_trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads CAF trips" ON public.receiving_caf_trips FOR SELECT TO authenticated USING(public.is_team_member(auth.uid()));
CREATE TABLE public.receiving_caf_matches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), trip_id uuid NOT NULL REFERENCES public.receiving_caf_trips(id),
 code text NOT NULL, scan_id uuid NOT NULL UNIQUE REFERENCES public.receiving_scans(id), UNIQUE(trip_id,code)
);
GRANT SELECT ON public.receiving_caf_matches TO authenticated;
GRANT ALL ON public.receiving_caf_matches TO service_role;
ALTER TABLE public.receiving_caf_matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads CAF matches" ON public.receiving_caf_matches FOR SELECT TO authenticated USING(public.is_team_member(auth.uid()));
CREATE FUNCTION public.create_receiving_caf_trip(p_id uuid,p_name text,p_manifest jsonb,p_sources jsonb,p_originals jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF EXISTS(SELECT 1 FROM receiving_caf_trips WHERE id=p_id) THEN RETURN p_id; END IF;
 IF jsonb_typeof(p_manifest)<>'array' OR jsonb_array_length(p_manifest) NOT BETWEEN 1 AND 10000 OR octet_length(p_originals::text)>40000000 THEN RAISE EXCEPTION 'CAFs inválidas ou muito grandes'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_manifest) LOOP
  IF coalesce(r->>'awb','') !~ '^[A-Z][A-Z0-9-]{2,59}$' OR nullif(trim(r->>'caf'),'') IS NULL OR coalesce(r->>'city','') NOT IN ('Antas','Canudos','Sítio','Novo Triunfo','Pedro Alexandre','Coronel','Jeremoabo','Uauá') THEN RAISE EXCEPTION 'Revise AWB, CAF e cidade'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_array_elements(p_manifest))<>(SELECT count(DISTINCT value->>'awb') FROM jsonb_array_elements(p_manifest)) THEN RAISE EXCEPTION 'AWB duplicado nas CAFs'; END IF;
 INSERT INTO receiving_caf_trips(id,name,manifest,sources,originals,created_by) VALUES(p_id,p_name,p_manifest,p_sources,p_originals,auth.uid()); RETURN p_id;
END $$;
CREATE FUNCTION public.scan_receiving_caf(p_trip uuid,p_code text,p_city text,p_scanner uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t receiving_caf_trips; item jsonb; s receiving_scans; c text := upper(regexp_replace(trim(p_code),'\s','','g'));
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 SELECT * INTO t FROM receiving_caf_trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Selecione uma viagem'; END IF;
 IF t.finalized_at IS NOT NULL THEN RETURN jsonb_build_object('status','closed'); END IF;
 IF c !~ '^[A-Z][A-Z0-9-]{2,59}$' THEN RETURN jsonb_build_object('status','invalid'); END IF;
 SELECT * INTO s FROM receiving_scans WHERE carrier='total_express' AND code=c AND archived_at IS NULL;
 IF FOUND THEN RETURN jsonb_build_object('status','duplicate','scan',to_jsonb(s)); END IF;
 SELECT value INTO item FROM jsonb_array_elements(t.manifest) WHERE value->>'awb'=c;
 IF item IS NULL THEN RETURN jsonb_build_object('status','outside'); END IF;
 IF item->>'city' IS DISTINCT FROM p_city THEN RETURN jsonb_build_object('status','city','city',item->>'city'); END IF;
 BEGIN
  INSERT INTO receiving_scans(carrier,city,code,scanner_id,scanned_by,scanned_by_email) VALUES('total_express',item->>'city',c,p_scanner,auth.uid(),auth.jwt()->>'email') RETURNING * INTO s;
 EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('status','duplicate'); END;
 INSERT INTO receiving_caf_matches(trip_id,code,scan_id) VALUES(p_trip,c,s.id);
 RETURN jsonb_build_object('status','success','scan',to_jsonb(s));
END $$;
CREATE FUNCTION public.finalize_receiving_caf(p_trip uuid) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t receiving_caf_trips;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 SELECT * INTO t FROM receiving_caf_trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Viagem não encontrada'; END IF;
 IF t.finalized_at IS NULL THEN UPDATE receiving_caf_trips SET finalized_at=clock_timestamp(),finalized_by=auth.uid() WHERE id=p_trip RETURNING * INTO t; END IF;
 RETURN t.finalized_at;
END $$;
REVOKE ALL ON FUNCTION public.create_receiving_caf_trip(uuid,text,jsonb,jsonb,jsonb), public.scan_receiving_caf(uuid,text,text,uuid), public.finalize_receiving_caf(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_receiving_caf_trip(uuid,text,jsonb,jsonb,jsonb), public.scan_receiving_caf(uuid,text,text,uuid), public.finalize_receiving_caf(uuid) TO authenticated;
ALTER PUBLICATION supabase_realtime ADD TABLE public.receiving_caf_trips;
COMMENT ON TABLE public.receiving_caf_trips IS 'Independent Total receiving manifests; original files and reviewed manifest preserved; only finalization RPC changes status.';
COMMENT ON TABLE public.receiving_caf_matches IS 'Immutable evidence connecting a reviewed CAF AWB to its independent receiving scan.';