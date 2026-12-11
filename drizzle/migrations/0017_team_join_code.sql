CREATE TABLE public.team_access_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
ALTER TABLE public.team_access_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_access_codes FROM anon, authenticated, public;
GRANT ALL ON public.team_access_codes TO service_role;
INSERT INTO public.team_access_codes(code_hash) VALUES ('$2a$10$jYm/JeOt4Ii1GIQM91RJNu.1c7LCNoKRrFeHYt0C/6z.4GG5YsmC.');

CREATE OR REPLACE FUNCTION public.join_team(p_code text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_uid uuid := auth.uid(); v_code text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF EXISTS (SELECT 1 FROM public.team_members WHERE user_id = v_uid) THEN RETURN true; END IF;
  v_code := lower(btrim(coalesce(p_code, auth.jwt() -> 'user_metadata' ->> 'team_code', '')));
  IF v_code = '' OR length(v_code) > 72 THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.team_access_codes WHERE revoked_at IS NULL AND code_hash = crypt(v_code, code_hash)) THEN RETURN false; END IF;
  INSERT INTO public.team_members(user_id) VALUES (v_uid) ON CONFLICT DO NOTHING;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.join_team(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.join_team(text) TO authenticated, service_role;

DROP POLICY "team adds packages" ON public.packages;
CREATE POLICY "team adds packages" ON public.packages FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND public.is_team_member(auth.uid()));
DROP POLICY "team adds batches" ON public.return_batches;
CREATE POLICY "team adds batches" ON public.return_batches FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND public.is_team_member(auth.uid()));
DROP POLICY "team adds pnr" ON public.pnr_items;
CREATE POLICY "team adds pnr" ON public.pnr_items FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND public.is_team_member(auth.uid()));