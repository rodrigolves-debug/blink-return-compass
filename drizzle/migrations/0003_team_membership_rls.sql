CREATE TABLE public.team_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read own row" ON public.team_members FOR SELECT TO authenticated USING (user_id = auth.uid());

INSERT INTO public.team_members(user_id) SELECT id FROM auth.users ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_team_member(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.team_members WHERE user_id = _uid) $$;
REVOKE EXECUTE ON FUNCTION public.is_team_member(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.is_team_member(uuid) TO authenticated;

DROP POLICY "team reads events" ON public.package_events;
CREATE POLICY "team reads events" ON public.package_events FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team reads pnr events" ON public.pnr_events;
CREATE POLICY "team reads pnr events" ON public.pnr_events FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team reads import rows" ON public.sheet_import_rows;
CREATE POLICY "team reads import rows" ON public.sheet_import_rows FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team reads batches" ON public.return_batches;
CREATE POLICY "team reads batches" ON public.return_batches FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team reads imports" ON public.sheet_imports;
CREATE POLICY "team reads imports" ON public.sheet_imports FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team reads packages" ON public.packages;
CREATE POLICY "team reads packages" ON public.packages FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team updates packages" ON public.packages;
CREATE POLICY "team updates packages" ON public.packages FOR UPDATE TO authenticated USING (public.is_team_member(auth.uid())) WITH CHECK (public.is_team_member(auth.uid()));
DROP POLICY "team reads pnr" ON public.pnr_items;
CREATE POLICY "team reads pnr" ON public.pnr_items FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
DROP POLICY "team updates pnr" ON public.pnr_items;
CREATE POLICY "team updates pnr" ON public.pnr_items FOR UPDATE TO authenticated USING (public.is_team_member(auth.uid())) WITH CHECK (public.is_team_member(auth.uid()));