CREATE FUNCTION public.can_correct_unconfirmed_soc(old_row jsonb,new_row jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(old_row->>'stage'='enviado_soc' AND new_row->>'stage'='na_base' AND old_row->>'confirmed_import_id' IS NULL AND new_row->>'confirmed_import_id' IS NULL AND new_row->>'sent_at' IS NULL AND new_row->>'sent_by_email' IS NULL AND new_row->>'shipment_id' IS NULL AND (old_row - ARRAY['stage','sent_at','sent_by_email','shipment_id','updated_at'])=(new_row - ARRAY['stage','sent_at','sent_by_email','shipment_id','updated_at']),false) $$;
REVOKE ALL ON FUNCTION public.can_correct_unconfirmed_soc(jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_correct_unconfirmed_soc(jsonb,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_soc_confirmation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.stage='enviado_soc' OR NEW.confirmed_import_id IS NOT NULL OR NEW.sent_at IS NOT NULL THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 ELSIF NEW.stage IS DISTINCT FROM OLD.stage OR NEW.confirmed_import_id IS DISTINCT FROM OLD.confirmed_import_id OR NEW.sent_at IS DISTINCT FROM OLD.sent_at OR NEW.sent_by_email IS DISTINCT FROM OLD.sent_by_email OR NEW.shipment_id IS DISTINCT FROM OLD.shipment_id THEN
  IF OLD.stage='conferencia_legado' THEN RAISE EXCEPTION 'Legado deve permanecer em conferência'; END IF;
  IF OLD.confirmed_import_id IS NOT NULL THEN RAISE EXCEPTION 'Confirmação preservada no histórico'; END IF;
  IF public.can_correct_unconfirmed_soc(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF;
  IF NEW.stage<>'enviado_soc' OR NEW.confirmed_import_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.sheet_imports i JOIN public.sheet_import_rows r ON r.import_id=i.id WHERE i.id=NEW.confirmed_import_id AND i.kind='soc' AND i.confirmed_at IS NOT NULL AND r.result='confirmado' AND r.package_id=NEW.id AND r.code=NEW.code AND r.carrier=NEW.carrier::text AND r.journey_type=CASE NEW.category WHEN 'pudo' THEN 'Forward' WHEN 'devolucao' THEN 'Return' WHEN 'duplicado' THEN 'DUPLICADA' ELSE 'AVARIAS' END) THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 END IF;
 RETURN NEW;
END $$;