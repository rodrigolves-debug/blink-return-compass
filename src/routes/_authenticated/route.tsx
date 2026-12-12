import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { ensureTeamAccess } from "@/lib/team.data";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    if (!await ensureTeamAccess(data.user.id)) throw redirect({ to: "/equipe" });
    return { user: data.user };
  },
  component: () => <Outlet />,
});
