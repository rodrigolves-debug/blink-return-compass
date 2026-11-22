ALTER TABLE public.sheet_imports ADD COLUMN kind text NOT NULL DEFAULT 'conferencia', ADD COLUMN confirmed_at timestamptz, ADD COLUMN original_base64 text, ADD COLUMN file_hash text;
CREATE UNIQUE INDEX sheet_imports_file_identity ON public.sheet_imports(kind, carrier, file_hash) WHERE file_hash IS NOT NULL;
ALTER TABLE public.packages ADD COLUMN confirmed_import_id uuid REFERENCES public.sheet_imports(id);
ALTER TABLE public.sheet_import_rows ADD COLUMN carrier text;
ALTER TABLE public.pnr_items ADD COLUMN source_import_id uuid REFERENCES public.sheet_imports(id), ADD COLUMN source_row integer;
CREATE UNIQUE INDEX pnr_source_line ON public.pnr_items(source_import_id,source_row) WHERE source_import_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.confirm_sheet_import(p_id uuid, p_kind text, p_carrier public.carrier, p_name text, p_file text, p_lines jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE imp uuid; existing public.sheet_imports; l jsonb; p public.packages; n integer; matches integer; result_code text; detail_text text; summary_data jsonb := '{}'::jsonb; seen_codes text[] := '{}'; now_at timestamptz := now(); expected_journey text; row_carrier text; actor_email text := auth.jwt()->>'email';
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_team_member(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF p_kind NOT IN ('soc','pnr') OR p_carrier IS NULL OR p_file IS NULL OR length(p_file)>14000000 OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines)=0 OR jsonb_array_length(p_lines)>5000 THEN RAISE EXCEPTION 'Arquivo inválido ou acima do limite'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_kind||p_carrier::text||md5(p_file),0));
 SELECT * INTO existing FROM public.sheet_imports WHERE kind=p_kind AND carrier=p_carrier AND file_hash=md5(p_file);
 IF FOUND THEN RETURN jsonb_build_object('id',existing.id,'summary',existing.summary,'reused',true); END IF;
 INSERT INTO public.sheet_imports(id,file_name,carrier,total_rows,created_by,created_by_email,kind,confirmed_at,original_base64,file_hash) VALUES(p_id,left(p_name,200),p_carrier,jsonb_array_length(p_lines),auth.uid(),actor_email,p_kind,now_at,p_file,md5(p_file)) RETURNING id INTO imp;
 PERFORM id FROM public.packages WHERE code IN (SELECT value->>'code' FROM jsonb_array_elements(p_lines)) ORDER BY id FOR UPDATE;
 FOR l IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  p := NULL; result_code := 'divergencia'; detail_text := ''; row_carrier := coalesce(nullif(l->>'carrier',''),p_carrier::text);
  IF coalesce(l->>'code','')='' THEN detail_text := 'Linha sem código';
  ELSIF row_carrier <> p_carrier::text THEN detail_text := 'Transportadora da linha divergente';
  ELSIF p_kind='soc' AND (SELECT count(*) FROM jsonb_array_elements(p_lines) x WHERE x.value->>'code'=l->>'code')>1 THEN detail_text := 'Código repetido na folha; nenhuma ocorrência baixada';
  ELSE
   SELECT count(*) INTO matches FROM public.packages WHERE code=l->>'code' AND carrier=p_carrier AND archived_at IS NULL;
   IF p_kind='pnr' THEN
    INSERT INTO public.pnr_items(code,carrier,notes,created_by,created_by_email,source_import_id,source_row) VALUES(l->>'code',p_carrier,'Importado: '||left(p_name,150),auth.uid(),actor_email,imp,(l->>'row')::integer);
    SELECT pk.* INTO p FROM public.packages pk WHERE pk.code=l->>'code' AND pk.carrier=p_carrier AND pk.stage='enviado_soc' AND EXISTS(SELECT 1 FROM public.sheet_imports i JOIN public.sheet_import_rows r ON r.import_id=i.id WHERE i.id=pk.confirmed_import_id AND i.kind='soc' AND i.confirmed_at IS NOT NULL AND r.package_id=pk.id AND r.code=pk.code AND r.result='confirmado') ORDER BY pk.id LIMIT 1;
    IF FOUND THEN result_code:='enviado'; detail_text:='Confirmado por importação SOC'; ELSE result_code:='pendente'; detail_text:='Sem confirmação válida de folha SOC'; END IF;
   ELSIF matches=0 THEN result_code:='nao_encontrado'; detail_text:='Não encontrado nesta transportadora';
   ELSIF coalesce(l->>'journey','')='' THEN detail_text:='Journey Type ausente';
   ELSE
    SELECT count(*) INTO n FROM public.packages WHERE code=l->>'code' AND carrier=p_carrier AND archived_at IS NULL AND CASE category WHEN 'pudo' THEN 'Forward' WHEN 'devolucao' THEN 'Return' WHEN 'duplicado' THEN 'DUPLICADA' ELSE 'AVARIAS' END=l->>'journey';
    IF n<>1 THEN detail_text:='Journey Type divergente ou pacote ambíguo';
    ELSE
     SELECT * INTO p FROM public.packages WHERE code=l->>'code' AND carrier=p_carrier AND archived_at IS NULL AND CASE category WHEN 'pudo' THEN 'Forward' WHEN 'devolucao' THEN 'Return' WHEN 'duplicado' THEN 'DUPLICADA' ELSE 'AVARIAS' END=l->>'journey';
     IF p.stage='conferencia_legado' THEN result_code:='legado'; detail_text:='Legado preservado, sem baixa';
     ELSIF p.stage='enviado_soc' AND p.confirmed_import_id IS NOT NULL THEN result_code:='enviado'; detail_text:='Já confirmado; não alterado';
     ELSE result_code:='confirmado'; detail_text:='Confirmado por esta folha SOC'; END IF;
    END IF;
   END IF;
  END IF;
  INSERT INTO public.sheet_import_rows(import_id,row_number,code,journey_type,result,detail,package_id,raw,carrier) VALUES(imp,(l->>'row')::integer,nullif(l->>'code',''),l->>'journey',result_code,detail_text,p.id,coalesce(l->'raw','{}'::jsonb),row_carrier);
  IF p_kind='soc' AND result_code='confirmado' THEN UPDATE public.packages SET stage='enviado_soc',sent_at=now_at,sent_by_email=actor_email,confirmed_import_id=imp WHERE id=p.id; END IF;
  summary_data:=jsonb_set(summary_data,ARRAY[result_code],to_jsonb(coalesce((summary_data->>result_code)::integer,0)+1));
 END LOOP;
 UPDATE public.sheet_imports SET summary=summary_data WHERE id=imp;
 RETURN jsonb_build_object('id',imp,'summary',summary_data,'reused',false);
END $$;
REVOKE ALL ON FUNCTION public.confirm_sheet_import(uuid,text,public.carrier,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_sheet_import(uuid,text,public.carrier,text,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_soc_confirmation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.stage='enviado_soc' OR NEW.confirmed_import_id IS NOT NULL OR NEW.sent_at IS NOT NULL THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 ELSIF NEW.stage IS DISTINCT FROM OLD.stage OR NEW.confirmed_import_id IS DISTINCT FROM OLD.confirmed_import_id OR NEW.sent_at IS DISTINCT FROM OLD.sent_at OR NEW.sent_by_email IS DISTINCT FROM OLD.sent_by_email THEN
  IF OLD.stage='conferencia_legado' THEN RAISE EXCEPTION 'Legado deve permanecer em conferência'; END IF;
  IF OLD.confirmed_import_id IS NOT NULL THEN RAISE EXCEPTION 'Confirmação preservada no histórico'; END IF;
  IF NEW.stage<>'enviado_soc' OR NEW.confirmed_import_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.sheet_imports i JOIN public.sheet_import_rows r ON r.import_id=i.id WHERE i.id=NEW.confirmed_import_id AND i.kind='soc' AND i.confirmed_at IS NOT NULL AND r.result='confirmado' AND r.package_id=NEW.id AND r.code=NEW.code AND r.carrier=NEW.carrier::text AND r.journey_type=CASE NEW.category WHEN 'pudo' THEN 'Forward' WHEN 'devolucao' THEN 'Return' WHEN 'duplicado' THEN 'DUPLICADA' ELSE 'AVARIAS' END) THEN RAISE EXCEPTION 'Envio exige confirmação de importação SOC'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_soc_confirmation BEFORE INSERT OR UPDATE ON public.packages FOR EACH ROW EXECUTE FUNCTION public.guard_soc_confirmation();
-- Proof headers and rows can only be created by the transactional function; existing read policies remain.
DROP POLICY "team adds imports" ON public.sheet_imports;
CREATE POLICY "team adds nonconfirming imports" ON public.sheet_imports FOR INSERT TO authenticated WITH CHECK(created_by=auth.uid() AND public.is_team_member(auth.uid()) AND kind='conferencia' AND confirmed_at IS NULL AND file_hash IS NULL AND original_base64 IS NULL);
DROP POLICY "team adds import rows" ON public.sheet_import_rows;
CREATE POLICY "team adds preview rows" ON public.sheet_import_rows FOR INSERT TO authenticated WITH CHECK(EXISTS(SELECT 1 FROM public.sheet_imports i WHERE i.id=import_id AND i.created_by=auth.uid() AND i.kind='conferencia' AND i.confirmed_at IS NULL));