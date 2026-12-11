import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import blinkLogo from "@/assets/blink-logo.png.asset.json";
import blinkTruck from "@/assets/blink-caminhao.webp.asset.json";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Blink Retornos" },
      { name: "description", content: "Acesso restrito à equipe da Blink Logística Inteligente." },
      { property: "og:title", content: "Entrar — Blink Retornos" },
      { property: "og:description", content: "Acesso restrito à equipe da Blink." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().email("E-mail inválido").max(255),
  password: z.string().min(8, "Senha com no mínimo 8 caracteres").max(72),
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "");
    const password = String(fd.get("password") ?? "");
    setBusy(true);
    try {
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
        if (error) throw error;
        toast.success("Enviamos um link para redefinir sua senha.");
        return;
      }
      const parsed = schema.safeParse({ email, password });
      if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Dados inválidos"); return; }
      if (mode === "up") {
        const teamCode = String(fd.get("team_code") ?? "").trim();
        if (!teamCode || teamCode.length > 72) { toast.error("Informe o código da equipe"); return; }
        const { data, error } = await supabase.auth.signUp({ ...parsed.data, options: { emailRedirectTo: window.location.origin, data: { team_code: teamCode } } });
        if (error) throw error;
        if (data.session) { navigate({ to: "/painel" }); return; }
        toast.success("Conta criada! Confirme pelo link enviado ao seu e-mail.");
        setMode("in");
      } else {
        const { error } = await supabase.auth.signInWithPassword(parsed.data);
        if (error) throw new Error("E-mail ou senha incorretos");
        navigate({ to: "/painel" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Algo deu errado");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <div className="stripe-tape absolute inset-x-0 top-0 h-3" />
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-sm bg-card p-1">
            <img src={blinkLogo.url} alt="Blink Logística Inteligente" className="h-full w-full object-contain" />
          </span>
          <span className="text-lg font-semibold">Blink Logística Inteligente</span>
        </div>
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">Doca de retornos</p>
          <h1 className="mt-4 max-w-md text-5xl font-extrabold leading-[1.05]">Para uma entrega eficiente, vem com a Blink Logística Inteligente.</h1>
          <p className="mt-6 max-w-sm text-primary-foreground/70">Shopee, iMile e Total Express num só lugar</p>
        </div>
        <div className="font-mono text-xs text-primary-foreground/50">Acesso restrito · dados confidenciais</div>
      </aside>
      <main className="grid-paper flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-sm border bg-card p-1">
            <img src={blinkLogo.url} alt="Blink Logística Inteligente" className="h-full w-full object-contain" />
          </span>
          <span className="font-semibold">Blink Retornos</span>
        </div>
        <img
          src={blinkTruck.url}
          alt="Caminhão de entrega da Blink Logística Inteligente"
          className="mx-auto mb-6 h-36 w-auto object-contain drop-shadow-[0_12px_20px_rgba(18,32,47,0.18)] sm:h-40"
        />
        <form onSubmit={onSubmit} className="w-full rounded-md border bg-card p-8 shadow-sm">
          <h2 className="text-2xl font-bold">{mode === "in" ? "Entrar" : mode === "up" ? "Criar acesso" : "Recuperar senha"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Use seu e-mail de trabalho.</p>
          <div className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            {mode !== "reset" && (
              <div className="space-y-1.5">
                <Label htmlFor="password">Senha</Label>
                <Input id="password" name="password" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} required />
              </div>
            )}
            {mode === "up" && (
              <div className="space-y-1.5">
                <Label htmlFor="team_code">Código da equipe</Label>
                <Input id="team_code" name="team_code" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={72} required aria-describedby="team_code_hint" />
                <p id="team_code_hint" className="text-xs text-muted-foreground">Peça o código ao responsável da base. Ele libera o acesso aos dados da equipe.</p>
              </div>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Aguarde…" : mode === "in" ? "Entrar" : mode === "up" ? "Criar conta" : "Enviar link"}
            </Button>
          </div>
          <div className="mt-6 flex justify-between text-sm">
            {mode === "in" ? (
              <>
                <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setMode("reset")}>Esqueci a senha</button>
                <button type="button" className="font-medium hover:underline" onClick={() => setMode("up")}>Criar acesso</button>
              </>
            ) : (
              <button type="button" className="font-medium hover:underline" onClick={() => setMode("in")}>Voltar para entrar</button>
            )}
          </div>
        </form>
        </div>
      </main>
    </div>
  );
}
