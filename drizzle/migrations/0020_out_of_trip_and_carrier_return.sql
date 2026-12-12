ALTER TABLE public.receiving_scans ADD COLUMN in_trip boolean;
COMMENT ON COLUMN public.receiving_scans.in_trip IS 'true = AWB listada na viagem CAF; false = recebida fora da viagem; null = transportadora sem romaneio';
ALTER TABLE public.packages ADD COLUMN in_trip boolean;
COMMENT ON COLUMN public.packages.in_trip IS 'true = AWB em uma CAF confirmada no momento da bipagem; false = fora da viagem; null = transportadora sem romaneio';
ALTER TABLE public.return_batches ADD COLUMN reference text, ADD COLUMN notes text;
CREATE INDEX packages_shipment_id_idx ON public.packages (shipment_id) WHERE shipment_id IS NOT NULL;

ALTER TABLE public.receiving_scans DISABLE TRIGGER guard_receiving_immutability;
UPDATE public.receiving_scans s SET in_trip = true WHERE s.carrier = 'total_express' AND EXISTS (SELECT 1 FROM public.receiving_caf_matches m WHERE m.scan_id = s.id);
ALTER TABLE public.receiving_scans ENABLE TRIGGER guard_receiving_immutability;

CREATE OR REPLACE FUNCTION public.stamp_receiving_scan() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
 NEW.scanned_at := clock_timestamp();
 IF NEW.carrier <> 'total_express' THEN NEW.in_trip := NULL; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.stamp_package_trip() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
 IF TG_OP = 'UPDATE' THEN NEW.in_trip := OLD.in_trip; RETURN NEW; END IF;
 IF NEW.carrier = 'total_express' THEN
  NEW.in_trip := EXISTS (SELECT 1 FROM public.receiving_caf_trips t WHERE t.manifest @> jsonb_build_array(jsonb_build_object('awb', NEW.code)));
 ELSE NEW.in_trip := NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER aa_stamp_package_trip BEFORE INSERT OR UPDATE ON public.packages FOR EACH ROW EXECUTE FUNCTION public.stamp_package_trip();

CREATE OR REPLACE FUNCTION public.scan_receiving_caf(p_trip uuid, p_code text, p_city text, p_scanner uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
 IF item IS NULL THEN
  -- Fora da viagem: registra normalmente, marcado, sem vínculo com a CAF.
  IF p_city IS NULL OR p_city NOT IN ('Antas','Canudos','Sítio','Novo Triunfo','Pedro Alexandre','Coronel','Jeremoabo','Uauá') THEN RAISE EXCEPTION 'Escolha a cidade do recebimento'; END IF;
  BEGIN
   INSERT INTO receiving_scans(carrier,city,code,scanner_id,scanned_by,scanned_by_email,in_trip) VALUES('total_express',p_city,c,p_scanner,auth.uid(),auth.jwt()->>'email',false) RETURNING * INTO s;
  EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('status','duplicate'); END;
  RETURN jsonb_build_object('status','outside','scan',to_jsonb(s));
 END IF;
 IF item->>'city' IS DISTINCT FROM p_city THEN RETURN jsonb_build_object('status','city','city',item->>'city'); END IF;
 BEGIN
  INSERT INTO receiving_scans(carrier,city,code,scanner_id,scanned_by,scanned_by_email,in_trip) VALUES('total_express',item->>'city',c,p_scanner,auth.uid(),auth.jwt()->>'email',true) RETURNING * INTO s;
 EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('status','duplicate'); END;
 INSERT INTO receiving_caf_matches(trip_id,code,scan_id) VALUES(p_trip,c,s.id);
 RETURN jsonb_build_object('status','success','scan',to_jsonb(s));
END $function$;

CREATE OR REPLACE FUNCTION public.guard_soc_confirmation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.stage IN ('enviado_soc','devolvido_transportadora') OR NEW.confirmed_import_id IS NOT NULL OR NEW.sent_at IS NOT NULL THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 ELSIF NEW.stage IS DISTINCT FROM OLD.stage OR NEW.confirmed_import_id IS DISTINCT FROM OLD.confirmed_import_id OR NEW.sent_at IS DISTINCT FROM OLD.sent_at OR NEW.sent_by_email IS DISTINCT FROM OLD.sent_by_email OR NEW.shipment_id IS DISTINCT FROM OLD.shipment_id THEN
  IF OLD.stage='conferencia_legado' THEN RAISE EXCEPTION 'Legado deve permanecer em conferência'; END IF;
  IF OLD.confirmed_import_id IS NOT NULL THEN RAISE EXCEPTION 'Confirmação preservada no histórico'; END IF;
  IF OLD.stage='devolvido_transportadora' THEN RAISE EXCEPTION 'Devolução à transportadora preservada no histórico'; END IF;
  IF public.can_correct_unconfirmed_soc(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF;
  IF NEW.stage='devolvido_transportadora' THEN
   IF OLD.stage<>'na_base' OR NEW.carrier='shopee' OR OLD.archived_at IS NOT NULL OR NEW.confirmed_import_id IS NOT NULL OR NEW.sent_at IS NULL OR NEW.sent_by_email IS NULL
      OR NOT EXISTS(SELECT 1 FROM public.return_batches b WHERE b.id=NEW.shipment_id AND b.kind='devolucao_transportadora' AND b.carrier=NEW.carrier)
   THEN RAISE EXCEPTION 'Devolução à transportadora exige registro explícito de devolução final'; END IF;
   RETURN NEW;
  END IF;
  IF NEW.stage<>'enviado_soc' OR NEW.confirmed_import_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.sheet_imports i JOIN public.sheet_import_rows r ON r.import_id=i.id WHERE i.id=NEW.confirmed_import_id AND i.kind='soc' AND i.confirmed_at IS NOT NULL AND r.result='confirmado' AND r.package_id=NEW.id AND r.code=NEW.code AND r.carrier=NEW.carrier::text AND r.journey_type=CASE NEW.category WHEN 'pudo' THEN 'Forward' WHEN 'devolucao' THEN 'Return' WHEN 'duplicado' THEN 'DUPLICADA' ELSE 'AVARIAS' END) THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_confirmed_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF (OLD.confirmed_import_id IS NOT NULL OR OLD.stage='devolvido_transportadora') AND (NEW.code IS DISTINCT FROM OLD.code OR NEW.category IS DISTINCT FROM OLD.category OR NEW.carrier IS DISTINCT FROM OLD.carrier) THEN RAISE EXCEPTION 'Identidade de pacote confirmado preservada'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.return_to_carrier(p_carrier public.carrier, p_ids uuid[], p_reference text, p_notes text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE b uuid; n integer; asked integer := coalesce(array_length(p_ids,1),0);
 ref text := nullif(btrim(coalesce(p_reference,'')),''); obs text := nullif(btrim(coalesce(p_notes,'')),'');
 who text := coalesce(auth.jwt()->>'email','');
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF who = '' THEN RAISE EXCEPTION 'Sessão sem e-mail identificado'; END IF;
 IF p_carrier = 'shopee' THEN RAISE EXCEPTION 'Shopee: a devolução ao SOC é confirmada pela importação da folha SOC'; END IF;
 IF asked = 0 OR asked > 5000 THEN RAISE EXCEPTION 'Selecione de 1 a 5000 pacotes'; END IF;
 IF length(ref) > 120 OR length(obs) > 500 THEN RAISE EXCEPTION 'Texto muito longo'; END IF;
 SELECT count(*) INTO n FROM (SELECT 1 FROM public.packages WHERE id = ANY(p_ids) AND carrier = p_carrier AND stage = 'na_base' AND archived_at IS NULL FOR UPDATE) x;
 IF n = 0 THEN RAISE EXCEPTION 'Nenhum dos pacotes selecionados está na base'; END IF;
 INSERT INTO public.return_batches(carrier,label,package_count,created_by,created_by_email,kind,reference,notes)
 VALUES(p_carrier, 'Devolução à ' || CASE p_carrier WHEN 'total_express' THEN 'Total Express' ELSE 'iMile' END || coalesce(' · ' || ref, ''), n, auth.uid(), who, 'devolucao_transportadora', ref, obs)
 RETURNING id INTO b;
 UPDATE public.packages SET stage = 'devolvido_transportadora', sent_at = now(), sent_by_email = who, shipment_id = b
 WHERE id = ANY(p_ids) AND carrier = p_carrier AND stage = 'na_base' AND archived_at IS NULL;
 RETURN jsonb_build_object('batch_id', b, 'count', n, 'skipped', asked - n);
END $function$;
REVOKE EXECUTE ON FUNCTION public.return_to_carrier(public.carrier, uuid[], text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.return_to_carrier(public.carrier, uuid[], text, text) TO authenticated, service_role;