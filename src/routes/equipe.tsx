import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import blinkLogo from "@/assets/blink-logo.png.asset.json";

export const Route = createFileRoute("/equipe")({
  head: () => ({ meta: [
    { title: "Entrar na equipe — Blink Retornos" },
    { name: "description", content: "Use o código da sua base para participar da equipe Blink e acessar os pacotes compartilhados." },
    { property: "og:title", content: "Entrar na equipe — Blink Retornos" },
    { property: "og:description", content: "Acesso à equipe Blink pelo código da base." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: JoinTeam,
});

function JoinTeam() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("team_code") ?? "").trim();
    if (!code) return;
    setBusy(true);
    try {
      const session = await supabase.auth.getUser();
      if (!session.data.user) { navigate({ to: "/auth", replace: true }); return; }
      const { data, error } = await supabase.rpc("join_team", { p_code: code });
      if (error) throw error;
      if (data !== true) { setWrong(true); return; }
      toast.success("Acesso liberado. Bem-vindo à equipe!");
      await qc.invalidateQueries();
      navigate({ to: "/painel", replace: true });
    } catch {
      toast.error("Não foi possível validar o código. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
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
          <Link to="/auth" className="font-medium hover:underline">Entrar com outra conta</Link>
          <button type="button" className="shrink-0 font-medium hover:underline" onClick={signOut}>Sair</button>
        </div>
      </form>
    </main>
  );
}
