import { createFileRoute, Outlet, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import blinkLogo from "@/assets/blink-logo.png.asset.json";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    // Membership is granted only by the team code; the code typed at sign-up travels in the account metadata.
    const own = await supabase.from("team_members").select("user_id").eq("user_id", data.user.id).maybeSingle();
    let member = !!own.data;
    if (!member && !own.error) {
      const joined = await supabase.rpc("join_team");
      member = joined.data === true;
    }
    return { user: data.user, member };
  },
  component: Gate,
});

function Gate() {
  const { member, user } = Route.useRouteContext();
  if (member) return <Outlet />;
  return <JoinTeam email={user.email ?? ""} />;
}

function JoinTeam({ email }: { email: string }) {
  const router = useRouter();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("team_code") ?? "").trim();
    if (!code) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("join_team", { p_code: code });
      if (error) throw error;
      if (data !== true) { setWrong(true); return; }
      toast.success("Acesso liberado. Bem-vindo à equipe!");
      await router.invalidate();
    } catch {
      toast.error("Não foi possível validar o código. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <main className="grid-paper flex min-h-screen items-center justify-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-md border bg-card p-8 shadow-sm">
        <img src={blinkLogo.url} alt="Blink Logística Inteligente" className="h-12 w-20 object-contain" />
        <h1 className="mt-4 text-2xl font-bold">Código da equipe</h1>
        <p className="mt-1 text-sm text-muted-foreground">Informe o código da base para acessar os pacotes, bipar e exportar.</p>
        <div className="mt-6 space-y-1.5">
          <Label htmlFor="team_code">Código</Label>
          <Input id="team_code" name="team_code" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={72} required autoFocus
            aria-invalid={wrong} aria-describedby={wrong ? "team_code_error" : undefined} onChange={() => setWrong(false)} />
          {wrong && <p id="team_code_error" role="alert" className="text-sm text-destructive">Código incorreto. Confira com o responsável da base.</p>}
        </div>
        <Button type="submit" className="mt-4 w-full" disabled={busy}>{busy ? "Aguarde…" : "Entrar na equipe"}</Button>
        <div className="mt-6 flex items-center justify-between gap-3 text-sm">
          <span className="truncate text-muted-foreground" title={email}>{email}</span>
          <button type="button" className="shrink-0 font-medium hover:underline" onClick={signOut}>Sair</button>
        </div>
      </form>
    </main>
  );
}
