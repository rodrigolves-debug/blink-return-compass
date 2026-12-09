CREATE TABLE public.label_folders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_by_email text DEFAULT (auth.jwt()->>'email'),
 created_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.label_folders TO authenticated;
GRANT ALL ON public.label_folders TO service_role;
ALTER TABLE public.label_folders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads label folders" ON public.label_folders FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
CREATE POLICY "team adds label folders" ON public.label_folders FOR INSERT TO authenticated WITH CHECK (public.is_team_member(auth.uid()) AND created_by = auth.uid());
CREATE POLICY "team updates label folders" ON public.label_folders FOR UPDATE TO authenticated USING (public.is_team_member(auth.uid())) WITH CHECK (public.is_team_member(auth.uid()));
CREATE UNIQUE INDEX label_folders_active_name ON public.label_folders (lower(btrim(name))) WHERE archived_at IS NULL;

CREATE TABLE public.labels (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 folder_id uuid NOT NULL REFERENCES public.label_folders(id),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
 color text NOT NULL DEFAULT 'azul' CHECK (color IN ('azul','laranja','verde','vermelho','amarelo','cinza')),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_by_email text DEFAULT (auth.jwt()->>'email'),
 created_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.labels TO authenticated;
GRANT ALL ON public.labels TO service_role;
ALTER TABLE public.labels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads labels" ON public.labels FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
CREATE POLICY "team adds labels" ON public.labels FOR INSERT TO authenticated WITH CHECK (public.is_team_member(auth.uid()) AND created_by = auth.uid());
CREATE POLICY "team updates labels" ON public.labels FOR UPDATE TO authenticated USING (public.is_team_member(auth.uid())) WITH CHECK (public.is_team_member(auth.uid()));
CREATE UNIQUE INDEX labels_active_name ON public.labels (folder_id, lower(btrim(name))) WHERE archived_at IS NULL;

CREATE TABLE public.label_codes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 label_id uuid NOT NULL REFERENCES public.labels(id),
 carrier public.carrier NOT NULL,
 code text NOT NULL CHECK (code = upper(regexp_replace(code, '\s', '', 'g')) AND length(code) BETWEEN 3 AND 60 AND code ~ '^[A-Z0-9-]+$'),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_by_email text DEFAULT (auth.jwt()->>'email'),
 created_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.label_codes TO authenticated;
GRANT ALL ON public.label_codes TO service_role;
ALTER TABLE public.label_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads label codes" ON public.label_codes FOR SELECT TO authenticated USING (public.is_team_member(auth.uid()));
CREATE POLICY "team adds label codes" ON public.label_codes FOR INSERT TO authenticated WITH CHECK (public.is_team_member(auth.uid()) AND created_by = auth.uid());
CREATE POLICY "team updates label codes" ON public.label_codes FOR UPDATE TO authenticated USING (public.is_team_member(auth.uid())) WITH CHECK (public.is_team_member(auth.uid()));
CREATE UNIQUE INDEX label_codes_active_unique ON public.label_codes (label_id, carrier, code) WHERE archived_at IS NULL;
CREATE INDEX label_codes_code ON public.label_codes (code) WHERE archived_at IS NULL;

-- Identidade imutável: só nome/cor/pasta e arquivamento podem mudar; o código etiquetado nunca é reescrito.
CREATE FUNCTION public.guard_label_identity() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_by_email IS DISTINCT FROM OLD.created_by_email OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
  RAISE EXCEPTION 'Dados de criação não podem ser alterados';
 END IF;
 IF TG_TABLE_NAME = 'label_codes' AND (to_jsonb(NEW) - 'archived_at') IS DISTINCT FROM (to_jsonb(OLD) - 'archived_at') THEN
  RAISE EXCEPTION 'Código etiquetado só pode ser arquivado';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_label_folders BEFORE UPDATE ON public.label_folders FOR EACH ROW EXECUTE FUNCTION public.guard_label_identity();
CREATE TRIGGER guard_labels BEFORE UPDATE ON public.labels FOR EACH ROW EXECUTE FUNCTION public.guard_label_identity();
CREATE TRIGGER guard_label_codes BEFORE UPDATE ON public.label_codes FOR EACH ROW EXECUTE FUNCTION public.guard_label_identity();
COMMENT ON COLUMN public.label_codes.created_by IS 'Authenticated user UUID; intentionally no foreign key to managed auth schema.';